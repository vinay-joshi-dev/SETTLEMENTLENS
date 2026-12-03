import bcrypt from 'bcryptjs';
import { BankTransaction } from '../models/BankTransaction';
import { Discrepancy } from '../models/Discrepancy';
import { GatewayTransaction } from '../models/GatewayTransaction';
import { ImportJob } from '../models/ImportJob';
import { InvestigationNote } from '../models/InvestigationNote';
import { Order } from '../models/Order';
import { ReconciliationMatch } from '../models/ReconciliationMatch';
import { ReconciliationRun } from '../models/ReconciliationRun';
import { Refund } from '../models/Refund';
import { Settlement } from '../models/Settlement';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { WorkspaceMember } from '../models/WorkspaceMember';
import { recordAuditLog } from './auditService';
import { parseUploadedBuffer, validateAndNormalizeRows } from './importParser';
import { runReconciliationEngine } from './reconciliationEngine';

export const DEMO_EMAIL = 'finance.demo@kaverihome.in';
export const DEMO_PASSWORD = 'DemoUser@2026';
export const DEMO_WORKSPACE_SLUG = 'kaveri-home-d2c-demo';

/**
 * Generates realistic Indian D2C e-commerce sample CSV datasets (Kaveri Home Goods Pvt Ltd)
 * with intentional reconciliation edge cases for demonstration and verification.
 */
export function getSampleCsvDatasets(): Record<'orders' | 'gateway' | 'bank' | 'refunds', string> {
  const ordersCsv = [
    'order_id,order_date,customer_name,customer_email,gross_amount,discount,tax,net_amount,payment_method,status',
    'KHG-2026-1001,2026-11-10,Aarav Sharma,aarav.sharma@example.in,2499.00,0.00,381.20,2499.00,UPI,paid',
    'KHG-2026-1002,2026-11-10,Priya Nair,priya.nair@example.in,4999.00,500.00,686.29,4499.00,Credit Card,paid',
    'KHG-2026-1003,2026-11-11,Rohan Kulkarni,rohan.k@example.in,1850.00,0.00,282.20,1850.00,UPI,paid',
    'KHG-2026-1004,2026-11-11,Meera Iyer,meera.iyer@example.in,3200.00,200.00,457.63,3000.00,NetBanking,paid',
    'KHG-2026-1005,2026-11-12,Vikram Patel,vikram.p@example.in,6500.00,0.00,991.53,6500.00,Credit Card,paid',
    'KHG-2026-1006,2026-11-12,Ananya Gupta,ananya.g@example.in,1299.00,0.00,198.15,1299.00,UPI,paid',
    'KHG-2026-1017,2026-11-13,Siddharth Rao,sid.rao@example.in,8400.00,400.00,1220.34,8000.00,Credit Card,paid',
    'KHG-2026-1008,2026-11-13,Neha Verma,neha.v@example.in,2750.00,0.00,419.49,2750.00,Debit Card,paid',
    'KHG-2026-1009,2026-11-14,Kabir Malhotra,kabir.m@example.in,5400.00,0.00,823.73,5400.00,UPI,paid',
    'KHG-2026-1010,2026-11-15,Divya Krishnan,divya.k@example.in,3600.00,0.00,549.15,3600.00,UPI,paid',
    'KHG-2026-1011,2026-11-16,Arjun Mehta,arjun.m@example.in,4200.00,0.00,640.68,4200.00,Credit Card,paid',
    'KHG-2026-1012,2026-11-17,Sneha Joshi,sneha.j@example.in,1950.00,0.00,297.46,1950.00,UPI,paid',
  ].join('\n');

  // Intentional cases:
  // 1001: Exact match + standard 2% fee + 18% GST -> settled on T+2
  // 1002: Exact match + settled on T+2
  // 1003: Amount mismatch (gateway captured 1800 vs order 1850) + settled
  // 1004: Unexpected gateway fee (charged 4% instead of 2%) + partial bank settlement
  // 1005: Delayed settlement (settled T+6 instead of T+2)
  // 1006: Missing gateway payment (no row in gateway!)
  // 1017: Duplicate transaction (two captured rows for KHG-2026-1017!)
  // 1008: Missing bank settlement (no bank credit!)
  // 1009: Gateway row has blank order_id -> tests fuzzy / amount+date probable match!
  // 1010: Exact match + settled + full refund
  // 1011: Exact match + settled + refund mismatch (refund > captured)
  // 1012: Exact match + settled
  // pay_RZP_9999: Unknown gateway transaction (no order)
  const gatewayCsv = [
    'gateway_payment_id,order_id,utr,gateway_name,transaction_date,settlement_date,gross_amount,gateway_fee,gst_on_fee,net_settlement_expected,payment_method,status',
    'pay_RZP_9001,KHG-2026-1001,HDFCR520261112001,Razorpay,2026-11-10,2026-11-12,2499.00,49.98,9.00,2440.02,UPI,captured',
    'pay_RZP_9002,KHG-2026-1002,HDFCR520261112002,Razorpay,2026-11-10,2026-11-12,4499.00,89.98,16.20,4392.82,Credit Card,captured',
    'pay_RZP_9003,KHG-2026-1003,HDFCR520261113003,Razorpay,2026-11-11,2026-11-13,1800.00,36.00,6.48,1757.52,UPI,captured',
    'pay_RZP_9004,KHG-2026-1004,HDFCR520261113004,Razorpay,2026-11-11,2026-11-13,3000.00,120.00,21.60,2858.40,NetBanking,captured',
    'pay_RZP_9005,KHG-2026-1005,HDFCR520261118005,Razorpay,2026-11-12,2026-11-18,6500.00,130.00,23.40,6346.60,Credit Card,captured',
    'pay_RZP_9007A,KHG-2026-1017,HDFCR520261115007,Razorpay,2026-11-13,2026-11-15,8000.00,160.00,28.80,7811.20,Credit Card,captured',
    'pay_RZP_9007B,KHG-2026-1017,HDFCR520261115008,Razorpay,2026-11-13,2026-11-15,8000.00,160.00,28.80,7811.20,Credit Card,captured',
    'pay_RZP_9008,KHG-2026-1008,,Razorpay,2026-11-13,,2750.00,55.00,9.90,2685.10,Debit Card,captured',
    'pay_RZP_9009,,HDFCR520261116009,Razorpay,2026-11-14,2026-11-16,5400.00,108.00,19.44,5272.56,UPI,captured',
    'pay_RZP_9010,KHG-2026-1010,HDFCR520261117010,Razorpay,2026-11-15,2026-11-17,3600.00,72.00,12.96,3515.04,UPI,captured',
    'pay_RZP_9011,KHG-2026-1011,HDFCR520261118011,Razorpay,2026-11-16,2026-11-18,4200.00,84.00,15.12,4100.88,Credit Card,captured',
    'pay_RZP_9012,KHG-2026-1012,HDFCR520261119012,Razorpay,2026-11-17,2026-11-19,1950.00,39.00,7.02,1903.98,UPI,captured',
    'pay_RZP_9999,ORD-EXT-8821,HDFCR520261119999,Razorpay,2026-11-17,2026-11-19,1490.00,29.80,5.36,1454.84,UPI,captured',
  ].join('\n');

  // Bank statement credits (HDFC Current Account)
  // Includes partial settlement on 9004 (2500.00 instead of 2858.40)
  // Includes unmatched bank credit HDFC-MISC-77812
  const bankCsv = [
    'bank_reference,utr,value_date,description,credit_amount,debit_amount,bank_account',
    'HDFCR520261112001,HDFCR520261112001,2026-11-12,NEFT CR RAZORPAY SOFTWARE PVT LTD SETTL 9001,2440.02,0.00,HDFC-CA-4891',
    'HDFCR520261112002,HDFCR520261112002,2026-11-12,NEFT CR RAZORPAY SOFTWARE PVT LTD SETTL 9002,4392.82,0.00,HDFC-CA-4891',
    'HDFCR520261113003,HDFCR520261113003,2026-11-13,NEFT CR RAZORPAY SOFTWARE PVT LTD SETTL 9003,1757.52,0.00,HDFC-CA-4891',
    'HDFCR520261113004,HDFCR520261113004,2026-11-13,NEFT CR RAZORPAY PARTIAL TRANCHE 9004,2500.00,0.00,HDFC-CA-4891',
    'HDFCR520261118005,HDFCR520261118005,2026-11-18,NEFT CR RAZORPAY DELAYED BATCH 9005,6346.60,0.00,HDFC-CA-4891',
    'HDFCR520261115007,HDFCR520261115007,2026-11-15,NEFT CR RAZORPAY SETTL 9007A,7811.20,0.00,HDFC-CA-4891',
    'HDFCR520261115008,HDFCR520261115008,2026-11-15,NEFT CR RAZORPAY SETTL 9007B,7811.20,0.00,HDFC-CA-4891',
    'HDFCR520261116009,HDFCR520261116009,2026-11-16,NEFT CR RAZORPAY SETTL 9009,5272.56,0.00,HDFC-CA-4891',
    'HDFCR520261117010,HDFCR520261117010,2026-11-17,NEFT CR RAZORPAY SETTL 9010,3515.04,0.00,HDFC-CA-4891',
    'HDFCR520261118011,HDFCR520261118011,2026-11-18,NEFT CR RAZORPAY SETTL 9011,4100.88,0.00,HDFC-CA-4891',
    'HDFCR520261119012,HDFCR520261119012,2026-11-19,NEFT CR RAZORPAY SETTL 9012,1903.98,0.00,HDFC-CA-4891',
    'HDFCR520261119999,HDFCR520261119999,2026-11-19,NEFT CR RAZORPAY SETTL 9999,1454.84,0.00,HDFC-CA-4891',
    'HDFC-MISC-77812,IMPS7781200451,2026-11-19,IMPS INWARD CREDIT CORP TREASURY MISC,12450.00,0.00,HDFC-CA-4891',
  ].join('\n');

  // Refunds CSV: valid refund on 1010, excessive refund on 1011
  const refundsCsv = [
    'refund_id,order_id,gateway_payment_id,utr,refund_date,refund_amount,reason,status',
    'rfnd_RZP_301,KHG-2026-1010,pay_RZP_9010,ARN881010,2026-11-18,3600.00,Customer returned damaged lamp,processed',
    'rfnd_RZP_302,KHG-2026-1011,pay_RZP_9011,ARN881011,2026-11-19,4700.00,Duplicate refund + goodwill credit,processed',
  ].join('\n');

  return {
    orders: ordersCsv,
    gateway: gatewayCsv,
    bank: bankCsv,
    refunds: refundsCsv,
  };
}

export async function seedDemoWorkspace(): Promise<{
  demoUserEmail: string;
  demoPassword: string;
  workspaceId: string;
}> {
  let demoUser = await User.findOne({ email: DEMO_EMAIL });
  if (!demoUser) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    demoUser = await User.create({
      name: 'Riya Deshmukh (Demo Lead)',
      email: DEMO_EMAIL,
      passwordHash,
      lastLoginAt: new Date(),
    });
  }

  let analystUser = await User.findOne({ email: 'analyst.demo@kaverihome.in' });
  if (!analystUser) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    analystUser = await User.create({
      name: 'Karthik Nair (Demo Analyst)',
      email: 'analyst.demo@kaverihome.in',
      passwordHash,
    });
  }

  let demoWorkspace = await Workspace.findOne({ slug: DEMO_WORKSPACE_SLUG });
  if (!demoWorkspace) {
    demoWorkspace = await Workspace.create({
      name: 'Kaveri Home Goods (Demo Workspace)',
      slug: DEMO_WORKSPACE_SLUG,
      currency: 'INR',
      isDemo: true,
      createdBy: demoUser._id,
      settings: {
        amountTolerancePaise: 100,
        dateWindowDays: 5,
        expectedSettlementDays: 2,
        expectedGatewayFeeBps: 200,
        gstOnFeeBps: 1800,
        fuzzyMatchThreshold: 65,
      },
    });
  }

  demoUser.defaultWorkspaceId = demoWorkspace._id;
  await demoUser.save();
  analystUser.defaultWorkspaceId = demoWorkspace._id;
  await analystUser.save();

  await WorkspaceMember.updateOne(
    { workspaceId: demoWorkspace._id, userId: demoUser._id },
    { $setOnInsert: { role: 'owner' } },
    { upsert: true }
  );
  await WorkspaceMember.updateOne(
    { workspaceId: demoWorkspace._id, userId: analystUser._id },
    { $setOnInsert: { role: 'analyst', invitedBy: demoUser._id } },
    { upsert: true }
  );

  const existingOrders = await Order.countDocuments({ workspaceId: demoWorkspace._id });
  if (existingOrders === 0) {
    const datasets = getSampleCsvDatasets();

    const importDataset = async (
      sourceType: 'orders' | 'gateway' | 'bank' | 'refunds',
      filename: string,
      csvContent: string
    ) => {
      const parsed = parseUploadedBuffer(Buffer.from(csvContent, 'utf8'), filename, sourceType);
      const validated = validateAndNormalizeRows(sourceType, parsed.rows, parsed.suggestedMapping);
      const job = await ImportJob.create({
        workspaceId: demoWorkspace!._id,
        uploadedBy: demoUser!._id,
        filename,
        fileFormat: 'csv',
        sourceType,
        status: 'completed',
        headers: parsed.headers,
        columnMapping: parsed.suggestedMapping,
        previewRows: parsed.rows.slice(0, 5),
        rawRows: [],
        totalRows: parsed.rows.length,
        successfulRows: validated.validRecords.length,
        failedRows: 0,
        validationErrors: [],
        confirmedAt: new Date(),
      });

      if (sourceType === 'orders') {
        await Order.insertMany(
          validated.validRecords.map((r) => ({
            ...r,
            workspaceId: demoWorkspace!._id,
            importJobId: job._id,
            currency: 'INR',
          }))
        );
      } else if (sourceType === 'gateway') {
        await GatewayTransaction.insertMany(
          validated.validRecords.map((r) => ({
            ...r,
            workspaceId: demoWorkspace!._id,
            importJobId: job._id,
            currency: 'INR',
          }))
        );
      } else if (sourceType === 'bank') {
        await BankTransaction.insertMany(
          validated.validRecords.map((r) => ({
            ...r,
            workspaceId: demoWorkspace!._id,
            importJobId: job._id,
            currency: 'INR',
          }))
        );
      } else if (sourceType === 'refunds') {
        await Refund.insertMany(
          validated.validRecords.map((r) => ({
            ...r,
            workspaceId: demoWorkspace!._id,
            importJobId: job._id,
            currency: 'INR',
          }))
        );
      }
    };

    await importDataset('orders', 'sample_orders_nov2026.csv', datasets.orders);
    await importDataset('gateway', 'sample_razorpay_nov2026.csv', datasets.gateway);
    await importDataset('bank', 'sample_hdfc_statement_nov2026.csv', datasets.bank);
    await importDataset('refunds', 'sample_refunds_nov2026.csv', datasets.refunds);

    await runReconciliationEngine(demoWorkspace._id, demoUser._id, {
      referenceDate: new Date('2026-11-25T00:00:00Z'),
    });

    // Add one realistic investigation note on the partial settlement discrepancy
    const partialDisc = await Discrepancy.findOne({
      workspaceId: demoWorkspace._id,
      type: 'partial_settlement',
    });
    if (partialDisc) {
      partialDisc.status = 'under_investigation';
      partialDisc.assignedTo = analystUser._id;
      await partialDisc.save();
      await InvestigationNote.create({
        workspaceId: demoWorkspace._id,
        discrepancyId: partialDisc._id,
        authorId: analystUser._id,
        authorName: analystUser.name,
        note: 'Raised ticket with Razorpay settlement desk regarding ₹358.40 shortfall on UTR HDFCR520261113004.',
        actionType: 'comment',
      });
    }

    await recordAuditLog({
      workspaceId: demoWorkspace._id,
      actorId: demoUser._id,
      actorEmail: demoUser.email,
      action: 'demo.seeded',
      entityType: 'Workspace',
      entityId: String(demoWorkspace._id),
      details: { message: 'Demo workspace seeded with sample Indian e-commerce dataset' },
    });
  }

  return {
    demoUserEmail: DEMO_EMAIL,
    demoPassword: DEMO_PASSWORD,
    workspaceId: String(demoWorkspace._id),
  };
}

export async function resetWorkspaceData(workspaceId: string): Promise<void> {
  await Promise.all([
    Order.deleteMany({ workspaceId }),
    GatewayTransaction.deleteMany({ workspaceId }),
    BankTransaction.deleteMany({ workspaceId }),
    Refund.deleteMany({ workspaceId }),
    ImportJob.deleteMany({ workspaceId }),
    ReconciliationRun.deleteMany({ workspaceId }),
    ReconciliationMatch.deleteMany({ workspaceId }),
    Discrepancy.deleteMany({ workspaceId }),
    InvestigationNote.deleteMany({ workspaceId }),
    Settlement.deleteMany({ workspaceId }),
  ]);
}

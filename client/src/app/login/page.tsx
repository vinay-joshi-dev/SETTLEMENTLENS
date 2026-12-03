'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      await refreshSession();
      router.push('/dashboard');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    setServerError(null);
    try {
      await apiRequest('/samples/demo-session', { method: 'POST' });
      await refreshSession();
      router.push('/dashboard');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to start demo workspace');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <Link href="/" className="mb-6 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-navy-900 text-white">
          <ShieldCheck className="h-5 w-5 text-blue-400" />
        </div>
        <div>
          <span className="block text-base font-bold text-navy-900">SettlementLens</span>
          <span className="block text-[11px] text-slate-500">Every transaction accounted for</span>
        </div>
      </Link>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in to your workspace</CardTitle>
          <CardDescription>Access reconciliation runs, discrepancy investigations, and reports.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {serverError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Work Email</label>
              <Input type="email" placeholder="finance@company.in" {...register('email')} />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Password</label>
              <Input type="password" placeholder="••••••••" {...register('password')} />
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase">
              <span className="bg-white px-2 text-slate-400">or try sample dataset</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleDemoLogin}
            disabled={demoLoading}
          >
            {demoLoading ? 'Launching Demo Workspace...' : 'One-Click Demo Workspace (INR Sample)'}
          </Button>
          <p className="text-center text-[11px] text-slate-500">
            Demo account: <code>finance.demo@kaverihome.in</code> / <code>DemoUser@2026</code>
          </p>

          <p className="pt-2 text-center text-xs text-slate-600">
            New to SettlementLens?{' '}
            <Link href="/register" className="font-medium text-blue-600 hover:underline">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

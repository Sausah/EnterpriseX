import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import LoginPage from '../src/app/login/page';
import { StatusBadge } from '../src/components/ui';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => ({
    login: vi.fn(),
    user: null,
    loading: false,
  }),
}));

describe('LoginPage & UI components', () => {
  it('renders login form with demo quick-fill buttons and fills credentials', () => {
    render(<LoginPage />);
    expect(screen.getByText(/Sign in to your workspace/i)).toBeInTheDocument();

    const adminBtn = screen.getByRole('button', { name: /Super Admin/i });
    fireEvent.click(adminBtn);

    expect(screen.getByLabelText(/Work Email/i)).toHaveValue('admin@enterprisex.com');
    expect(screen.getByLabelText(/^Password$/i)).toHaveValue('Admin@123456');
  });

  it('toggles password visibility', () => {
    render(<LoginPage />);
    const passInput = screen.getByLabelText(/^Password$/i);
    expect(passInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(passInput).toHaveAttribute('type', 'text');
  });

  it('renders readable status badges', () => {
    render(<StatusBadge status="AWAITING_APPROVAL" />);
    expect(screen.getByText('AWAITING APPROVAL')).toBeInTheDocument();
  });
});

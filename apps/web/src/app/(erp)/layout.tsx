import React from 'react';
import { ErpShell } from '@/components/layout/ErpShell';

export default function ErpLayout({ children }: { children: React.ReactNode }) {
  return <ErpShell>{children}</ErpShell>;
}

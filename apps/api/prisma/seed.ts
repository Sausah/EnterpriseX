import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ALL_PERMISSIONS, ROLE_PERMISSION_MATRIX } from '@enterprisex/shared';

const prisma = new PrismaClient();

async function seed() {
  console.log('Seeding EnterpriseX ERP database...');

  // 1. Organization
  const org = await prisma.organization.upsert({
    where: { code: 'ENTX-US' },
    update: {},
    create: {
      code: 'ENTX-US',
      name: 'EnterpriseX Global Corp',
      baseCurrency: 'USD',
    },
  });

  // 2. Branches
  const hq = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'HQ-SF' } },
    update: {},
    create: { organizationId: org.id, code: 'HQ-SF', name: 'San Francisco HQ', location: 'San Francisco, CA' },
  });
  const east = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'EAST-NY' } },
    update: {},
    create: { organizationId: org.id, code: 'EAST-NY', name: 'New York Regional', location: 'New York, NY' },
  });

  // 3. Departments
  const deptDefs = [
    { code: 'FIN', name: 'Finance & Accounting', branchId: hq.id },
    { code: 'PROC', name: 'Procurement', branchId: hq.id },
    { code: 'SALES', name: 'Sales & Revenue', branchId: east.id },
    { code: 'OPS', name: 'Warehouse Operations', branchId: east.id },
    { code: 'IT', name: 'Information Technology', branchId: hq.id },
  ];
  const deptMap: Record<string, string> = {};
  for (const d of deptDefs) {
    const rec = await prisma.department.upsert({
      where: { organizationId_code: { organizationId: org.id, code: d.code } },
      update: {},
      create: { organizationId: org.id, code: d.code, name: d.name, branchId: d.branchId },
    });
    deptMap[d.code] = rec.id;
  }

  // 4. Warehouses
  const whSF = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'WH-SF-01' } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: hq.id,
      code: 'WH-SF-01',
      name: 'SF Main Distribution Center',
      address: '100 Market St, San Francisco, CA',
    },
  });
  const whNY = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'WH-NY-01' } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: east.id,
      code: 'WH-NY-01',
      name: 'NY East Fulfillment Hub',
      address: '250 Hudson St, New York, NY',
    },
  });

  // 5. Permissions & Roles
  const permMap: Record<string, string> = {};
  for (const code of ALL_PERMISSIONS) {
    const p = await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: `Permission: ${code}` },
    });
    permMap[code] = p.id;
  }

  const roleMap: Record<string, string> = {};
  for (const [code, perms] of Object.entries(ROLE_PERMISSION_MATRIX)) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code } },
      update: {},
      create: {
        organizationId: org.id,
        code,
        name: code.replace(/_/g, ' '),
        description: `System role for ${code.replace(/_/g, ' ')}`,
        isSystem: true,
      },
    });
    roleMap[code] = role.id;

    for (const pCode of perms) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permMap[pCode] } },
        update: {},
        create: { roleId: role.id, permissionId: permMap[pCode] },
      });
    }
  }

  // 6. Demo Users (deterministic passwords for effortless evaluation!)
  const demoUsers = [
    { email: 'admin@enterprisex.com', name: 'Sarah Chen (Admin)', pass: 'Admin@123456', role: 'SUPER_ADMIN', dept: 'IT', branch: hq.id },
    { email: 'finance@enterprisex.com', name: 'David Miller (Finance)', pass: 'Finance@123456', role: 'FINANCE_MANAGER', dept: 'FIN', branch: hq.id },
    { email: 'procurement@enterprisex.com', name: 'Priya Patel (Procurement)', pass: 'Procure@123456', role: 'PROCUREMENT_MANAGER', dept: 'PROC', branch: hq.id },
    { email: 'sales@enterprisex.com', name: 'James Carter (Sales)', pass: 'Sales@123456', role: 'SALES_MANAGER', dept: 'SALES', branch: east.id },
    { email: 'warehouse@enterprisex.com', name: 'Elena Gomez (Warehouse)', pass: 'Warehouse@123456', role: 'WAREHOUSE_MANAGER', dept: 'OPS', branch: east.id },
    { email: 'auditor@enterprisex.com', name: 'Michael Brooks (Auditor)', pass: 'Auditor@123456', role: 'AUDITOR', dept: 'FIN', branch: hq.id },
  ];

  let adminId = '';
  for (const u of demoUsers) {
    const hash = await bcrypt.hash(u.pass, 10);
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { passwordHash: hash, isActive: true },
      create: {
        organizationId: org.id,
        branchId: u.branch,
        departmentId: deptMap[u.dept],
        email: u.email,
        name: u.name,
        passwordHash: hash,
        isActive: true,
      },
    });
    if (u.role === 'SUPER_ADMIN') adminId = user.id;
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roleMap[u.role] } },
      update: {},
      create: { userId: user.id, roleId: roleMap[u.role] },
    });
  }

  // 7. Chart of Accounts
  const coa = [
    { code: '1000', name: 'Cash & Operating Bank', type: 'ASSET' },
    { code: '1100', name: 'Accounts Receivable', type: 'ASSET' },
    { code: '1200', name: 'Inventory Asset', type: 'ASSET' },
    { code: '1500', name: 'Property & Equipment', type: 'ASSET' },
    { code: '2000', name: 'Accounts Payable', type: 'LIABILITY' },
    { code: '2100', name: 'GRNI Clearing Account', type: 'LIABILITY' },
    { code: '2200', name: 'Sales Tax Payable', type: 'LIABILITY' },
    { code: '3000', name: 'Share Capital', type: 'EQUITY' },
    { code: '3100', name: 'Retained Earnings', type: 'EQUITY' },
    { code: '4000', name: 'Product Sales Revenue', type: 'REVENUE' },
    { code: '4100', name: 'Enterprise Services Revenue', type: 'REVENUE' },
    { code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE' },
    { code: '6000', name: 'Operating Expenses', type: 'EXPENSE' },
    { code: '6100', name: 'Cloud & Infrastructure', type: 'EXPENSE' },
    { code: '6200', name: 'Payroll & Benefits', type: 'EXPENSE' },
  ];
  const accMap: Record<string, string> = {};
  for (const a of coa) {
    const rec = await prisma.account.upsert({
      where: { organizationId_code: { organizationId: org.id, code: a.code } },
      update: {},
      create: { organizationId: org.id, code: a.code, name: a.name, type: a.type, isSystem: true },
    });
    accMap[a.code] = rec.id;
  }

  // 8. Vendors & Customers
  const vendor1 = await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'VND-1001' } },
    update: {},
    create: { organizationId: org.id, code: 'VND-1001', name: 'Apex Semiconductor Supply', email: 'billing@apexsemi.example', paymentTerms: 30 },
  });
  await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'VND-1002' } },
    update: {},
    create: { organizationId: org.id, code: 'VND-1002', name: 'Global Logistics Freight Co', email: 'ap@globallogistics.example', paymentTerms: 45 },
  });

  const cust1 = await prisma.customer.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'CUS-2001' } },
    update: {},
    create: { organizationId: org.id, code: 'CUS-2001', name: 'Orion Enterprise Systems', email: 'finance@orionsys.example', creditLimit: 250000 },
  });
  await prisma.customer.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'CUS-2002' } },
    update: {},
    create: { organizationId: org.id, code: 'CUS-2002', name: 'Nova Health Technologies', email: 'accounts@novahealth.example', creditLimit: 180000 },
  });

  // 9. Items & Stock Balances
  const itemsData = [
    { sku: 'SRV-RACK-01', name: 'Enterprise Blade Server X4', category: 'Hardware', cost: 2400, price: 3900, reorder: 8, sfQty: 24, nyQty: 12 },
    { sku: 'NET-SWT-48', name: '48-Port Fiber Core Switch', category: 'Networking', cost: 850, price: 1450, reorder: 10, sfQty: 30, nyQty: 6 },
    { sku: 'STR-NVME-4T', name: '4TB Enterprise NVMe Array', category: 'Storage', cost: 320, price: 580, reorder: 20, sfQty: 15, nyQty: 40 },
    { sku: 'UPS-PDU-3K', name: 'Smart Rack UPS 3000VA', category: 'Power', cost: 480, price: 820, reorder: 10, sfQty: 18, nyQty: 14 },
  ];
  const itemIds: Record<string, string> = {};
  for (const it of itemsData) {
    const rec = await prisma.item.upsert({
      where: { organizationId_sku: { organizationId: org.id, sku: it.sku } },
      update: {},
      create: {
        organizationId: org.id,
        sku: it.sku,
        name: it.name,
        category: it.category,
        standardCost: it.cost,
        sellingPrice: it.price,
        reorderPoint: it.reorder,
      },
    });
    itemIds[it.sku] = rec.id;

    await prisma.stockBalance.upsert({
      where: { itemId_warehouseId: { itemId: rec.id, warehouseId: whSF.id } },
      update: {},
      create: { itemId: rec.id, warehouseId: whSF.id, quantity: it.sfQty, avgUnitCost: it.cost },
    });
    await prisma.stockBalance.upsert({
      where: { itemId_warehouseId: { itemId: rec.id, warehouseId: whNY.id } },
      update: {},
      create: { itemId: rec.id, warehouseId: whNY.id, quantity: it.nyQty, avgUnitCost: it.cost },
    });
  }

  // 10. Opening Balanced Journals (idempotent check)
  const jeCount = await prisma.journalEntry.count({ where: { organizationId: org.id } });
  if (jeCount === 0) {
    await prisma.journalEntry.create({
      data: {
        organizationId: org.id,
        entryNumber: 'JE-202612-000001',
        description: 'Opening capital & balance sheet initialization',
        sourceModule: 'MANUAL',
        status: 'POSTED',
        totalDebit: 650000,
        totalCredit: 650000,
        createdById: adminId,
        postedAt: new Date(),
        lines: {
          create: [
            { accountId: accMap['1000'], description: 'Opening cash', debit: 420000, credit: 0 },
            { accountId: accMap['1200'], description: 'Opening inventory', debit: 150000, credit: 0 },
            { accountId: accMap['1500'], description: 'HQ equipment', debit: 80000, credit: 0 },
            { accountId: accMap['3000'], description: 'Share capital', debit: 0, credit: 500000 },
            { accountId: accMap['3100'], description: 'Retained earnings', debit: 0, credit: 150000 },
          ],
        },
      },
    });
    await prisma.journalEntry.create({
      data: {
        organizationId: org.id,
        entryNumber: 'JE-202612-000002',
        description: 'Q4 Enterprise software & hardware revenue',
        sourceModule: 'SALES',
        status: 'POSTED',
        totalDebit: 185000,
        totalCredit: 185000,
        createdById: adminId,
        postedAt: new Date(),
        lines: {
          create: [
            { accountId: accMap['1000'], description: 'Customer receipts', debit: 110000, credit: 0 },
            { accountId: accMap['1100'], description: 'Accounts receivable', debit: 75000, credit: 0 },
            { accountId: accMap['4000'], description: 'Product sales revenue', debit: 0, credit: 140000 },
            { accountId: accMap['4100'], description: 'Services revenue', debit: 0, credit: 45000 },
          ],
        },
      },
    });
    await prisma.journalEntry.create({
      data: {
        organizationId: org.id,
        entryNumber: 'JE-202612-000003',
        description: 'Q4 operating & payroll expenses',
        sourceModule: 'MANUAL',
        status: 'POSTED',
        totalDebit: 92000,
        totalCredit: 92000,
        createdById: adminId,
        postedAt: new Date(),
        lines: {
          create: [
            { accountId: accMap['6100'], description: 'Cloud hosting', debit: 18000, credit: 0 },
            { accountId: accMap['6200'], description: 'Engineering & ops payroll', debit: 74000, credit: 0 },
            { accountId: accMap['1000'], description: 'Bank payment', debit: 0, credit: 62000 },
            { accountId: accMap['2000'], description: 'Vendor payable', debit: 0, credit: 30000 },
          ],
        },
      },
    });

    // Seed sample PO & Approval Request
    const po = await prisma.purchaseOrder.create({
      data: {
        organizationId: org.id,
        vendorId: vendor1.id,
        poNumber: 'PO-202612-000101',
        status: 'PENDING_APPROVAL',
        notes: 'Replenish NY fiber switches below reorder point',
        totalAmount: 17000,
        createdById: adminId,
        lines: {
          create: [{ itemId: itemIds['NET-SWT-48'], quantity: 20, unitPrice: 850, lineTotal: 17000 }],
        },
      },
    });
    await prisma.approvalRequest.create({
      data: {
        organizationId: org.id,
        entityType: 'PURCHASE_ORDER',
        entityId: po.id,
        entityRef: po.poNumber,
        title: `Purchase Order to ${vendor1.name}`,
        amount: 17000,
        status: 'PENDING',
        requestedById: adminId,
        actions: { create: [{ actorUserId: adminId, action: 'SUBMITTED' }] },
      },
    });

    // Sample Sales Invoice (open AR)
    await prisma.invoice.create({
      data: {
        organizationId: org.id,
        invoiceNumber: 'SINV-202612-000201',
        type: 'SALES',
        customerId: cust1.id,
        dueDate: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
        status: 'POSTED',
        subtotal: 75000,
        taxAmount: 0,
        totalAmount: 75000,
        paidAmount: 0,
        createdById: adminId,
        postedAt: new Date(),
        lines: {
          create: [{ itemId: itemIds['SRV-RACK-01'], description: 'Enterprise Blade Server X4 deployment', quantity: 10, unitPrice: 7500, lineTotal: 75000 }],
        },
      },
    });

    // Sample Purchase Invoice (open AP)
    await prisma.invoice.create({
      data: {
        organizationId: org.id,
        invoiceNumber: 'PINV-202612-000301',
        type: 'PURCHASE',
        vendorId: vendor1.id,
        externalRef: 'APEX-2026-881',
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        status: 'POSTED',
        subtotal: 30000,
        taxAmount: 0,
        totalAmount: 30000,
        paidAmount: 0,
        createdById: adminId,
        postedAt: new Date(),
        lines: {
          create: [{ description: 'Quarterly semiconductor component lot', quantity: 1, unitPrice: 30000, lineTotal: 30000 }],
        },
      },
    });

    // Notification
    await prisma.notification.create({
      data: {
        organizationId: org.id,
        userId: adminId,
        title: 'Approval Required: PO-202612-000101',
        message: 'Purchase order of $17,000.00 to Apex Semiconductor Supply awaits review.',
        category: 'APPROVAL',
        link: '/approvals',
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: org.id,
        actorUserId: adminId,
        action: 'SYSTEM_SEEDED',
        resourceType: 'Organization',
        resourceId: org.id,
        afterData: { note: 'Initial EnterpriseX ERP demo dataset loaded' },
      },
    });
  }

  console.log('Seed complete! Demo login: admin@enterprisex.com / Admin@123456');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

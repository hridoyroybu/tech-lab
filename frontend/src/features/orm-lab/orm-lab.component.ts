import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

type CodeTab = 'sql' | 'orm';

interface OrmProblem {
  title: string;
  description: string;
  sql: string;
  orm: string;
}

@Component({
  selector: 'app-orm-lab',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './orm-lab.component.html',
  styleUrl: './orm-lab.component.scss',
})
export class OrmLabComponent {
  activeTab: CodeTab = 'sql';

  readonly problems: OrmProblem[] = [
    {
      title: 'Find all users',
      description: 'Load every user row from the users table.',
      sql: `SELECT *
FROM users;`,
      orm: `const users = await prisma.user.findMany();`,
    },
    {
      title: 'Find user by id',
      description: 'Load one exact user using the primary key.',
      sql: `SELECT *
FROM users
WHERE id = 42;`,
      orm: `const user = await prisma.user.findUnique({
  where: { id: 42 },
});`,
    },
    {
      title: 'Find active users',
      description: 'Filter rows by a boolean column.',
      sql: `SELECT *
FROM users
WHERE is_active = true;`,
      orm: `const users = await prisma.user.findMany({
  where: { isActive: true },
});`,
    },
    {
      title: 'Search users',
      description: 'Find users whose name or email contains a word.',
      sql: `SELECT *
FROM users
WHERE name ILIKE '%rahim%'
   OR email ILIKE '%rahim%';`,
      orm: `const users = await prisma.user.findMany({
  where: {
    OR: [
      { name: { contains: 'rahim', mode: 'insensitive' } },
      { email: { contains: 'rahim', mode: 'insensitive' } },
    ],
  },
});`,
    },
    {
      title: 'Find latest users',
      description: 'Sort by newest first and return only a few rows.',
      sql: `SELECT *
FROM users
ORDER BY created_at DESC
LIMIT 10;`,
      orm: `const users = await prisma.user.findMany({
  orderBy: { createdAt: 'desc' },
  take: 10,
});`,
    },
    {
      title: 'Paginate users',
      description: 'Load page 3 when each page shows 10 users.',
      sql: `SELECT *
FROM users
ORDER BY created_at DESC
LIMIT 10 OFFSET 20;`,
      orm: `const users = await prisma.user.findMany({
  orderBy: { createdAt: 'desc' },
  take: 10,
  skip: 20,
});`,
    },
    {
      title: 'Count users',
      description: 'Return only the number of matching users.',
      sql: `SELECT COUNT(*) AS total
FROM users
WHERE is_active = true;`,
      orm: `const total = await prisma.user.count({
  where: { isActive: true },
});`,
    },
    {
      title: 'Find max age',
      description: 'Find the highest value in a numeric column.',
      sql: `SELECT MAX(age) AS max_age
FROM users;`,
      orm: `const result = await prisma.user.aggregate({
  _max: { age: true },
});`,
    },
    {
      title: 'Group by role',
      description: 'Count how many users exist in each role.',
      sql: `SELECT role, COUNT(*) AS total
FROM users
GROUP BY role
ORDER BY total DESC;`,
      orm: `const result = await prisma.user.groupBy({
  by: ['role'],
  _count: { _all: true },
  orderBy: { _count: { role: 'desc' } },
});`,
    },
    {
      title: 'Join user orders',
      description: 'Show users together with their orders using a foreign key.',
      sql: `SELECT
  u.id,
  u.name,
  o.id AS order_id,
  o.total_amount,
  o.status
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE o.status = 'paid'
ORDER BY o.created_at DESC;`,
      orm: `const users = await prisma.user.findMany({
  where: {
    orders: {
      some: { status: 'paid' },
    },
  },
  include: {
    orders: {
      where: { status: 'paid' },
      orderBy: { createdAt: 'desc' },
    },
  },
});`,
    },
    {
      title: 'Left join order count',
      description: 'Keep users even when they have no orders, then count their orders.',
      sql: `SELECT
  u.id,
  u.name,
  COUNT(o.id) AS order_count
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
GROUP BY u.id, u.name
ORDER BY order_count DESC;`,
      orm: `const users = await prisma.user.findMany({
  select: {
    id: true,
    name: true,
    _count: {
      select: { orders: true },
    },
  },
  orderBy: {
    orders: { _count: 'desc' },
  },
});`,
    },
    {
      title: 'Users with role',
      description: 'Filter through a many-to-many relation such as users and roles.',
      sql: `SELECT u.*
FROM users u
JOIN user_roles ur ON ur.user_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.name = 'admin';`,
      orm: `const admins = await prisma.user.findMany({
  where: {
    roles: {
      some: {
        role: { name: 'admin' },
      },
    },
  },
});`,
    },
    {
      title: 'Nested relation filter',
      description: 'Find users who bought a product from a specific category.',
      sql: `SELECT DISTINCT u.*
FROM users u
JOIN orders o ON o.user_id = u.id
JOIN order_items oi ON oi.order_id = o.id
JOIN products p ON p.id = oi.product_id
WHERE p.category = 'laptop'
  AND o.status = 'paid';`,
      orm: `const users = await prisma.user.findMany({
  where: {
    orders: {
      some: {
        status: 'paid',
        items: {
          some: {
            product: { category: 'laptop' },
          },
        },
      },
    },
  },
});`,
    },
    {
      title: 'Having total spend',
      description: 'Find customers whose paid order total is above a threshold.',
      sql: `SELECT
  u.id,
  u.name,
  SUM(o.total_amount) AS total_spent
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE o.status = 'paid'
GROUP BY u.id, u.name
HAVING SUM(o.total_amount) > 1000
ORDER BY total_spent DESC;`,
      orm: `// Prisma can group one model easily, but complex joins
// with HAVING often become clearer as raw SQL.
const result = await prisma.$queryRaw\`
  SELECT u.id, u.name, SUM(o.total_amount) AS total_spent
  FROM users u
  JOIN orders o ON o.user_id = u.id
  WHERE o.status = 'paid'
  GROUP BY u.id, u.name
  HAVING SUM(o.total_amount) > 1000
  ORDER BY total_spent DESC
\`;`,
    },
    {
      title: 'Create order transaction',
      description: 'Create an order and its items together so partial data is not saved.',
      sql: `BEGIN;

INSERT INTO orders (user_id, status, total_amount)
VALUES (42, 'pending', 250)
RETURNING id;

INSERT INTO order_items (order_id, product_id, quantity, price)
VALUES
  ($order_id, 10, 1, 150),
  ($order_id, 11, 2, 50);

COMMIT;`,
      orm: `const order = await prisma.$transaction(async (tx) => {
  return tx.order.create({
    data: {
      userId: 42,
      status: 'pending',
      totalAmount: 250,
      items: {
        create: [
          { productId: 10, quantity: 1, price: 150 },
          { productId: 11, quantity: 2, price: 50 },
        ],
      },
    },
    include: { items: true },
  });
});`,
    },
    {
      title: 'Users with no orders',
      description: 'Find rows where a related record does not exist.',
      sql: `SELECT u.*
FROM users u
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.user_id = u.id
);`,
      orm: `const users = await prisma.user.findMany({
  where: {
    orders: {
      none: {},
    },
  },
});`,
    },
    {
      title: 'Date range filter',
      description: 'Find users created within a specific time window.',
      sql: `SELECT *
FROM users
WHERE created_at >= DATE '2026-01-01'
  AND created_at < DATE '2026-02-01'
ORDER BY created_at DESC;`,
      orm: `const users = await prisma.user.findMany({
  where: {
    createdAt: {
      gte: new Date('2026-01-01'),
      lt: new Date('2026-02-01'),
    },
  },
  orderBy: { createdAt: 'desc' },
});`,
    },
    {
      title: 'Distinct countries',
      description: 'Return unique values instead of duplicate rows.',
      sql: `SELECT DISTINCT country
FROM users
WHERE country IS NOT NULL
ORDER BY country;`,
      orm: `const countries = await prisma.user.findMany({
  where: {
    country: { not: null },
  },
  distinct: ['country'],
  select: { country: true },
  orderBy: { country: 'asc' },
});`,
    },
    {
      title: 'Soft delete user',
      description: 'Hide a row without physically deleting it from the table.',
      sql: `UPDATE users
SET deleted_at = now(),
    updated_at = now()
WHERE id = 42
RETURNING *;`,
      orm: `const user = await prisma.user.update({
  where: { id: 42 },
  data: {
    deletedAt: new Date(),
  },
});`,
    },
    {
      title: 'Upsert user',
      description: 'Update if the email exists, otherwise create a new row.',
      sql: `INSERT INTO users (email, name, is_active)
VALUES ('mira@example.com', 'Mira', true)
ON CONFLICT (email)
DO UPDATE SET
  name = EXCLUDED.name,
  is_active = EXCLUDED.is_active,
  updated_at = now()
RETURNING *;`,
      orm: `const user = await prisma.user.upsert({
  where: { email: 'mira@example.com' },
  update: {
    name: 'Mira',
    isActive: true,
  },
  create: {
    email: 'mira@example.com',
    name: 'Mira',
    isActive: true,
  },
});`,
    },
    {
      title: 'JSON preference query',
      description: 'Filter by a value stored inside a JSON column.',
      sql: `SELECT *
FROM users
WHERE preferences ->> 'theme' = 'dark'
  AND preferences ->> 'language' = 'en';`,
      orm: `const users = await prisma.user.findMany({
  where: {
    AND: [
      {
        preferences: {
          path: ['theme'],
          equals: 'dark',
        },
      },
      {
        preferences: {
        path: ['language'],
        equals: 'en',
      },
      },
    ],
  },
});`,
    },
    {
      title: 'Update user status',
      description: 'Change one user row and return the updated data.',
      sql: `UPDATE users
SET is_active = false,
    updated_at = now()
WHERE id = 42
RETURNING *;`,
      orm: `const user = await prisma.user.update({
  where: { id: 42 },
  data: { isActive: false },
});`,
    },
  ];

  selected = this.problems[0];

  setTab(tab: CodeTab): void {
    this.activeTab = tab;
  }

  selectProblem(problem: OrmProblem): void {
    this.selected = problem;
  }
}

export const ADMIN_ROLE_KEYS = ['course_rep', 'moderator', 'admin', 'super_admin'] as const;
export type AdminRoleKey = (typeof ADMIN_ROLE_KEYS)[number];

export const ADMIN_PERMISSIONS = [
  'analytics.read',
  'operations.read',
  'accounts.read',
  'accounts.manage',
  'catalogue.read',
  'catalogue.propose_review',
  'catalogue.verify',
  'contributions.review',
  'moderation.read',
  'moderation.act',
  'subscriptions.read',
  'subscriptions.manage',
  'rewards.manage',
  'audit.read',
  'roles.manage',
  'system.config'
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_METADATA: Record<
  AdminPermission,
  { label: string; category: string; description: string }
> = {
  'analytics.read': {
    label: 'View Product Analytics',
    category: 'Analytics',
    description: 'View aggregate funnels, retention, cohort metrics, and feature adoption (no PII).'
  },
  'operations.read': {
    label: 'View Operational Telemetry',
    category: 'Operations',
    description: 'Inspect API latency, HTTP error trends, rate limits, and sanitized runtime errors.'
  },
  'accounts.read': {
    label: 'View Student Accounts',
    category: 'Accounts',
    description: 'Search student account records, onboarding state, and restriction status.'
  },
  'accounts.manage': {
    label: 'Manage Student Accounts',
    category: 'Accounts',
    description: 'Suspend, reinstate, or process account deletion lifecycle actions.'
  },
  'catalogue.read': {
    label: 'View Academic Catalogue',
    category: 'Catalogue',
    description: 'Inspect institutions, programmes, courses, history, proposals, and discrepancies.'
  },
  'catalogue.propose_review': {
    label: 'Review Course Proposals',
    category: 'Catalogue',
    description: 'Review student-proposed courses and catalogue discrepancy flags.'
  },
  'catalogue.verify': {
    label: 'Verify Official Catalogue Records',
    category: 'Catalogue',
    description: 'Reconcile proposals, update official course metadata, and preserve session history.'
  },
  'contributions.review': {
    label: 'Review Material Contributions',
    category: 'Moderation',
    description: 'Inspect quarantined student PDFs and approve, reject, or request corrections.'
  },
  'moderation.read': {
    label: 'View Content Reports',
    category: 'Moderation',
    description: 'Inspect reported materials, quiz flags, and reported messages with minimal scope.'
  },
  'moderation.act': {
    label: 'Take Moderation Actions',
    category: 'Moderation',
    description: 'Resolve reports, hide/takedown violating content, and record enforcement actions.'
  },
  'subscriptions.read': {
    label: 'View Subscriptions & Rewards',
    category: 'Subscriptions',
    description: 'View subscription plans, history, and reward ledger summaries.'
  },
  'subscriptions.manage': {
    label: 'Manage Subscriptions',
    category: 'Subscriptions',
    description: 'Configure subscription plans and manage subscription states.'
  },
  'rewards.manage': {
    label: 'Manage Rewards Ledger',
    category: 'Subscriptions',
    description: 'Configure reward rules, issue controlled rewards, or revoke unconsumed rewards.'
  },
  'audit.read': {
    label: 'View Audit Logs',
    category: 'Governance',
    description: 'Read immutable administrative audit history and correlation records.'
  },
  'roles.manage': {
    label: 'Manage Administrative Roles',
    category: 'Governance',
    description: 'Grant and revoke administrative roles and permissions.'
  },
  'system.config': {
    label: 'System Configuration',
    category: 'Governance',
    description: 'Toggle platform feature flags and administrative operational controls.'
  }
};

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRoleKey, readonly AdminPermission[]> = {
  course_rep: ['catalogue.read', 'catalogue.propose_review'],
  moderator: [
    'analytics.read',
    'catalogue.read',
    'contributions.review',
    'moderation.read',
    'moderation.act'
  ],
  admin: [
    'analytics.read',
    'operations.read',
    'accounts.read',
    'accounts.manage',
    'catalogue.read',
    'catalogue.propose_review',
    'catalogue.verify',
    'contributions.review',
    'moderation.read',
    'moderation.act',
    'subscriptions.read',
    'subscriptions.manage',
    'rewards.manage',
    'audit.read'
  ],
  super_admin: [...ADMIN_PERMISSIONS]
};

export const MIN_ANALYTICS_COHORT_SIZE = 5;

export function resolveEffectiveAdminPermissions(params: {
  isPlatformOwner: boolean;
  roles: readonly string[];
  explicitPermissions: readonly string[];
}): AdminPermission[] {
  if (params.isPlatformOwner || params.roles.includes('super_admin')) {
    return [...ADMIN_PERMISSIONS];
  }
  const allowed = new Set<string>(ADMIN_PERMISSIONS);
  const resolved = new Set<AdminPermission>();

  for (const role of params.roles) {
    if ((ADMIN_ROLE_KEYS as readonly string[]).includes(role)) {
      for (const perm of DEFAULT_ROLE_PERMISSIONS[role as AdminRoleKey]) {
        resolved.add(perm);
      }
    }
  }
  for (const perm of params.explicitPermissions) {
    if (allowed.has(perm)) {
      resolved.add(perm as AdminPermission);
    }
  }
  return Array.from(resolved);
}

export function hasAdminPermission(
  effectivePermissions: readonly string[],
  required: AdminPermission
): boolean {
  return effectivePermissions.includes(required);
}

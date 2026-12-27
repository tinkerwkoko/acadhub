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
  'calendar.manage',
  'pods.read',
  'pods.manage',
  'quizzes.manage',
  'matching.read',
  'files.read',
  'contributions.review',
  'moderation.read',
  'moderation.act',
  'subscriptions.read',
  'subscriptions.manage',
  'finance.read',
  'payments.manage',
  'refunds.manage',
  'rewards.manage',
  'support.read',
  'support.manage',
  'announcements.manage',
  'notifications.manage',
  'infrastructure.read',
  'integrations.manage',
  'exports.create',
  'privacy.manage',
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
  'calendar.manage': {
    label: 'Manage Academic Calendar',
    category: 'Catalogue',
    description: 'Create, publish, and archive semester dates, deadlines, and exam periods.'
  },
  'pods.read': {
    label: 'View Course Pods',
    category: 'Community',
    description: 'Inspect Course Pod directory, membership counts, and aggregate pod health (no message bodies).'
  },
  'pods.manage': {
    label: 'Manage Course Pods',
    category: 'Community',
    description: 'Archive pods, adjust membership caps, and remove violating members (audited).'
  },
  'quizzes.manage': {
    label: 'Manage Quizzes & Question Bank',
    category: 'Learning',
    description: 'Create, update, review, and retire practice quizzes and questions.'
  },
  'matching.read': {
    label: 'View Partner Matching Intelligence',
    category: 'Community',
    description: 'Inspect matching requests, partnerships, FT/PT isolation, and safety metadata (no DM bodies).'
  },
  'files.read': {
    label: 'View Content & File Registry',
    category: 'Operations',
    description: 'Inspect unified metadata inventory of course materials, quarantine files, and pod assets.'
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
    category: 'Finance',
    description: 'View subscription plans, history, and reward ledger summaries.'
  },
  'subscriptions.manage': {
    label: 'Manage Subscriptions',
    category: 'Finance',
    description: 'Configure subscription plans, entitlements, and versioned pricing.'
  },
  'finance.read': {
    label: 'View Payments & Finance',
    category: 'Finance',
    description: 'Inspect verified payment transactions, webhook logs, refunds, disputes, and net revenue.'
  },
  'payments.manage': {
    label: 'Manage Payments & Reconciliation',
    category: 'Finance',
    description: 'Manage payment provider records, reconciliation, and sandbox test charges.'
  },
  'refunds.manage': {
    label: 'Issue Refunds',
    category: 'Finance',
    description: 'Approve and record full or partial refunds (requires confirmation & audited).'
  },
  'rewards.manage': {
    label: 'Manage Rewards Ledger',
    category: 'Finance',
    description: 'Configure reward rules, issue controlled rewards, or revoke unconsumed rewards.'
  },
  'support.read': {
    label: 'View Support Tickets',
    category: 'Support',
    description: 'Inspect student support tickets, SLA state, and internal notes.'
  },
  'support.manage': {
    label: 'Manage Support Tickets',
    category: 'Support',
    description: 'Assign tickets, reply to students, add internal notes, and resolve issues.'
  },
  'announcements.manage': {
    label: 'Manage Announcements',
    category: 'Support',
    description: 'Draft, schedule, publish, and archive targeted platform announcements.'
  },
  'notifications.manage': {
    label: 'Manage Notifications',
    category: 'Support',
    description: 'Manage notification templates and inspect delivery/failure logs.'
  },
  'infrastructure.read': {
    label: 'View Infrastructure & Alerts',
    category: 'Operations',
    description: 'Inspect provider metric snapshots (Cloudflare, R2, Supabase, Render) and operational alerts.'
  },
  'integrations.manage': {
    label: 'Manage External Integrations',
    category: 'Governance',
    description: 'Manage provider integration configurations and health collection settings.'
  },
  'exports.create': {
    label: 'Create Audited Data Exports',
    category: 'Governance',
    description: 'Generate permission-scoped CSV exports with k<5 suppression and audit logging.'
  },
  'privacy.manage': {
    label: 'Manage Privacy & Compliance',
    category: 'Governance',
    description: 'Process NDPA data access, export, deletion, and consent-withdrawal requests.'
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
    'pods.read',
    'files.read',
    'contributions.review',
    'moderation.read',
    'moderation.act',
    'support.read'
  ],
  admin: [
    'analytics.read',
    'operations.read',
    'infrastructure.read',
    'accounts.read',
    'accounts.manage',
    'catalogue.read',
    'catalogue.propose_review',
    'catalogue.verify',
    'calendar.manage',
    'pods.read',
    'pods.manage',
    'quizzes.manage',
    'matching.read',
    'files.read',
    'contributions.review',
    'moderation.read',
    'moderation.act',
    'subscriptions.read',
    'subscriptions.manage',
    'finance.read',
    'rewards.manage',
    'support.read',
    'support.manage',
    'announcements.manage',
    'notifications.manage',
    'exports.create',
    'privacy.manage',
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

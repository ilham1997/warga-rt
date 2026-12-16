export interface User {
  id: string;
  name: string;
  email: string;
  is_platform_admin: boolean;
  platform_role?: 'superadmin' | 'support' | null;
  platform_role_label?: string | null;
  platform_active?: boolean;
  mfa_enabled?: boolean;
  created_at?: string;
}

export interface Region {
  code: string;
  name: string;
}

export interface RegionValue {
  province_code: string;
  regency_code: string;
  district_code: string;
  village_code: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  rt_number: string;
  rw_number: string;
  village: string;
  village_code: string | null;
  district: string;
  district_code: string | null;
  city: string;
  regency_code: string | null;
  province: string;
  province_code: string | null;
  postal_code: string | null;
  secretariat_address: string | null;
  head_name: string | null;
  contact_phone: string | null;
  latitude: number | null;
  longitude: number | null;
  logo_path: string | null;
  logo_url?: string | null;
  status: string;
  status_label: string;
  trial_ends_at: string | null;
  created_at?: string;
}

export interface Membership {
    id: string;
    role: string;
    role_label: string;
    roles?: string[];
    role_labels?: string[];
    resident_id: string | null;
    social_access: boolean;
    joined_at: string | null;
  }

export interface Quota {
  used: number;
  limit: number | null;
}

export interface EntitlementSummary {
  source: 'subscription' | 'license' | null;
  plan: { id: string; name: string; code: string } | null;
  features: Record<string, string>;
  starts_at: string | null;
  ends_at: string | null;
  quotas: Record<string, Quota>;
}

export interface AuthSession {
    user: User;
    token: string | null;
    context: 'tenant' | 'platform';
    tenant: Tenant | null;
    membership: Membership | null;
    permissions: string[];
    entitlement: EntitlementSummary | null;
    privacy?: { policy_version: string; consent_current: boolean };
  }

export interface PlanPrice {
  id: string;
  purchase_type: 'subscription' | 'lifetime' | 'trial';
  purchase_type_label: string;
  billing_interval: 'monthly' | 'yearly' | 'one_time' | null;
  billing_interval_label: string | null;
  price: number;
  currency: string;
  duration_days: number | null;
  is_active: boolean;
}

export interface PlanFeature {
  id: string;
  feature_key: string;
  value: string;
}

export interface Plan {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
  prices: PlanPrice[];
  features: Record<string, string>;
  features_list: PlanFeature[];
  subscriptions_count?: number;
  created_at?: string;
}

export interface PaginationLink {
  url: string | null;
  label: string;
  active: boolean;
}

export interface Paginated<T> {
  current_page: number;
  data: T[];
  first_page_url: string;
  from: number | null;
  last_page: number;
  last_page_url: string;
  links: PaginationLink[];
  next_page_url: string | null;
  path: string;
  per_page: number;
  prev_page_url: string | null;
  to: number | null;
  total: number;
}

export interface Household {
  id: string;
  kk_number: string;
  kk_number_full: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  rt_number: string;
  rw_number: string;
  village: string;
  village_code: string | null;
  district: string;
  district_code: string | null;
  city: string;
  regency_code: string | null;
  province: string;
  province_code: string | null;
  postal_code: string | null;
  kk_issued_at: string | null;
  status: string;
  status_label: string;
  notes: string | null;
  head_name?: string | null;
  members_count?: number;
  residents?: Resident[];
  created_at?: string;
  updated_at?: string;
}

export interface StatusHistory {
  id: string;
  status: string;
  status_label: string;
  effective_date: string;
  reason: string | null;
  recorded_by: string | null;
  created_at: string;
}

export interface Resident {
  id: string;
  household_id: string;
  nik: string;
  nik_full: string | null;
  full_name: string;
  gender: 'L' | 'P';
  birth_place: string | null;
  birth_date: string | null;
  relationship: string;
  is_head_of_family: boolean;
  marital_status: string | null;
  religion: string | null;
  citizenship: string | null;
  education: string | null;
  occupation: string | null;
  father_name: string | null;
  mother_name: string | null;
  life_status: string;
  domicile_status: string;
  housing_status: string | null;
  phone: string | null;
  moved_in_at: string | null;
  status: string;
  status_label: string;
  notes: string | null;
    household?: Household | null;
    status_histories?: StatusHistory[];
    latest_status_history?: StatusHistory | null;
    created_at?: string;
    updated_at?: string;
  }

export interface ContributionType {
  id: string;
  name: string;
  description: string | null;
  default_amount: number;
  billing_unit: 'household' | 'resident';
  billing_unit_label: string;
  frequency: 'monthly' | 'yearly' | 'once' | 'custom';
  frequency_label: string;
  due_day: number | null;
  is_active: boolean;
  bills_count?: number;
  created_at?: string;
}

export interface BillHousehold {
  id: string;
  kk_number: string;
  head_name: string | null;
  address: string;
}

export interface BillPayment {
  id: string;
  bill_id: string;
  amount: number;
  paid_at: string;
  method: string;
  method_label: string;
  reference: string | null;
  proof_url: string | null;
  status: string;
  status_label: string;
  notes: string | null;
  receiver: string | null;
  created_at: string;
}

export interface Bill {
  id: string;
  period: string;
  amount: number;
  adjustment: number;
  net_amount: number;
  paid_total: number;
  remaining_amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  status_label: string;
  due_date: string;
  notes: string | null;
  contribution_type?: {
    id: string;
    name: string;
    billing_unit: string;
    billing_unit_label: string;
    frequency: string;
  } | null;
  household?: BillHousehold | null;
  resident?: { id: string; full_name: string } | null;
  payments?: BillPayment[];
  created_at: string;
}

export interface Payment {
  id: string;
  bill_id: string;
  amount: number;
  paid_at: string;
  method: string;
  method_label: string;
  reference: string | null;
  proof_url: string | null;
  status: string;
  status_label: string;
  notes: string | null;
  receiver: string | null;
  bill?: {
    id: string;
    period: string;
    status: string;
    contribution_type: string | null;
    household: { id: string; head_name: string | null; address: string } | null;
  } | null;
  created_at: string;
}

export interface SocialAssessment {
  id: string;
  decile: number | null;
  source: string;
  assessed_at: string;
  verification_status: string;
  verification_status_label: string;
  notes: string | null;
  household: { id: string; head_name: string | null; address: string } | null;
  resident: { id: string; full_name: string } | null;
  recorded_by: string | null;
  created_at: string;
}

export interface PkhRecord {
  id: string;
  participation_status: string;
  participation_status_label: string;
  reference_number: string | null;
  has_reference_number: boolean;
  start_date: string | null;
  end_date: string | null;
  source: string;
  verified_at: string | null;
  verification_status: string;
  verification_status_label: string;
  notes: string | null;
  household: { id: string; head_name: string | null; address: string } | null;
  resident: { id: string; full_name: string } | null;
  recorded_by: string | null;
  created_at: string;
}

export interface TenantMembership {
  id: string;
  user: User;
  role: string;
  role_label: string;
  roles?: string[];
  role_labels?: string[];
  status: string;
  social_access: boolean;
  joined_at: string | null;
  created_at: string;
}

export interface AppRelease {
  id: string;
  version: string;
  original_filename: string;
  file_size: number;
  checksum: string | null;
  release_notes: string | null;
  published_at: string | null;
  uploaded_by?: { id: string; name: string } | null;
  download_url: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  action: string;
  entity_type: string;
  entity_type_full: string;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  ip_address: string | null;
  latitude: number | null;
  longitude: number | null;
  user: { id: string; name: string } | null;
  tenant?: { id: string; name: string } | null;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  subtotal: number;
  discount: number;
  total: number;
  status: string;
  status_label: string;
  ordered_at: string;
  tenant?: { id: string; name: string; slug: string } | null;
  items?: {
    id: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    plan: { id: string; name: string; code: string } | null;
    purchase_type: string | null;
    billing_interval: string | null;
    duration_days: number | null;
  }[];
  payments?: {
    id: string;
    provider: string;
    provider_reference: string | null;
    checkout_url?: string | null;
    qr_data_url?: string | null;
    proof_url?: string | null;
    amount: number;
    status: string;
    paid_at: string | null;
  }[];
  created_at: string;
}

export interface Subscription {
    id: string;
    status: string;
    status_label: string;
    starts_at: string;
    ends_at: string;
    grace_ends_at: string | null;
    plan_price_id?: string | null;
    billing_interval?: string | null;
    billing_interval_label?: string | null;
    purchase_type?: string | null;
    plan?: Plan | null;
    tenant?: { id: string; name: string; slug: string } | null;
    created_at: string;
  }

export interface License {
  id: string;
  license_key: string;
  status: string;
  status_label: string;
  issued_at: string;
  expires_at: string | null;
  plan?: Plan | null;
  tenant?: { id: string; name: string; slug: string } | null;
}

export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  rt_number: string;
  rw_number: string;
  village: string;
  district: string;
  city: string;
  province: string;
  status: string;
  status_label: string;
  trial_ends_at: string | null;
  households_count?: number;
  residents_count?: number;
  users_count?: number;
  owner?: { id: string; name: string; email: string } | null;
  created_at: string;
}

export interface DashboardData {
  generated_at: string;
  period: string;
  households: {
    active: number;
    needs_verification: number;
  };
  residents: {
    active: number;
    male: number;
    female: number;
    needs_verification: number;
    age_groups: { children: number; productive: number; elderly: number };
  };
  contributions: {
    billed: number;
    paid: number;
    outstanding: number;
    arrears: number;
    bills_count: number;
    paid_count: number;
    partial_count: number;
    unpaid_count: number;
  };
  recent_payments: {
    id: string;
    amount: number;
    paid_at: string;
    method: string;
    method_label: string;
    household: string | null;
    head_name: string | null;
    contribution_type: string | null;
    period: string | null;
    receiver: string | null;
  }[];
  trend: {
    period: string;
    label: string;
    billed: number;
    paid: number;
    outstanding: number;
  }[];
  social: {
    assessed_households: number;
    needs_update: number;
    deciles: { decile: number | null; total: number }[];
    pkh_registered: number;
    pkh_needs_verification: number;
    pkh_total: number;
  } | null;
}

export interface SubscriptionDetail {
  active: {
    source: 'subscription' | 'license' | null;
    plan: Plan | null;
    subscription: Subscription | null;
    license: License | null;
    starts_at: string | null;
    ends_at: string | null;
    is_lifetime: boolean;
    features: Record<string, string>;
  };
  quotas: Record<string, Quota>;
  payment_gateway?: { enabled: boolean; provider: string };
  orders: Order[];
  subscriptions: Subscription[];
  licenses: License[];
}

export interface AppSettings {
  app_name: string;
  app_description: string;
  logo_url: string | null;
  logo_path?: string | null;
  login_background_url?: string | null;
  login_background_path?: string | null;
  payment_gateway_enabled?: boolean;
    payment_gateway_provider?: string | null;
    payment_gateway_merchant_id?: string | null;
    payment_gateway_server_key?: string | null;
    payment_gateway_server_key_set?: boolean;
    payment_gateway_webhook_token_set?: boolean;
  }

export interface LetterRequest {
  id: string;
  letter_number: string;
  letter_type: string;
  type_label: string;
  letter_template_id?: string | null;
  template?: { id: string; name: string; category: string } | null;
  recipient: string | null;
  purpose: string;
  details: Record<string, string> | null;
  letter_date: string;
  status: string;
  signed_at?: string | null;
  signed_by?: string | null;
  verification_token?: string | null;
  resident?: {
    id: string;
    full_name: string;
  } | null;
  household?: { id: string; head_name: string | null; address: string } | null;
  created_by?: string | null;
  created_at: string;
}

export interface LetterTemplate {
  id: string;
  name: string;
  category: string;
  category_label: string;
  content: string;
  is_active: boolean;
  creator?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LetterApplication {
  id: string;
  letter_type: string;
  type_label: string;
  recipient: string | null;
  purpose: string;
  status: string;
  status_label: string;
  admin_notes: string | null;
  resident?: { id: string; full_name: string } | null;
  household?: { id: string; head_name: string | null; address: string } | null;
  template?: { id: string; name: string; category: string } | null;
  approver?: string | null;
  approved_at?: string | null;
  letter?: { id: string; letter_number: string; letter_date: string } | null;
  created_at: string;
}

export interface CitizenSubmission {
  id: string;
  type: string;
  type_label: string;
  subject: string;
  message: string;
  status: string;
  status_label: string;
  priority: string;
  response: string | null;
  resident?: { id: string; full_name: string; phone: string | null } | null;
  household?: { id: string; head_name: string | null; address: string } | null;
  handler?: string | null;
  handled_at?: string | null;
  created_at: string;
}

export interface PortalOverview {
  resident: {
    id: string;
    full_name: string;
    nik: string;
    household_id: string;
    kk_number: string | null;
    address: string | null;
    phone: string | null;
  };
  counts: { applications_pending: number; submissions_open: number };
  applications: { data: LetterApplication[] };
  submissions: { data: CitizenSubmission[] };
  templates: { data: LetterTemplate[] };
}

export interface MapData {
  tenant: {
    id: string | null;
    name: string | null;
    latitude: number | null;
    longitude: number | null;
    address: string | null;
  };
  households: {
    id: string;
    kk_number: string;
    head_name: string | null;
    address: string;
    latitude: number;
    longitude: number;
    status: string;
  }[];
}

export interface ResidentOption {
  id: string;
  full_name: string;
  nik: string;
  nik_full: string | null;
  household_id: string;
  kk_number: string | null;
  address: string | null;
  relationship: string;
  is_head_of_family: boolean;
}

export interface HouseholdsReportResponse extends Paginated<Household> {
  stats: {
    total_households: number;
    total_residents: number;
    active_households: number;
    head_of_family: number;
  };
  generated_at: string;
}

export interface PlatformDashboard {
  tenants: {
    total: number;
    by_status: Record<string, number>;
  };
  subscriptions: {
    active: number;
    licenses: number;
  };
  orders: {
    pending: number;
    paid: number;
    revenue: number;
  };
  recent_orders: Order[];
  recent_tenants: PlatformTenant[];
  recent_activity: AuditLog[];
  generated_at: string;
}

export interface PopulationReport {
  households: {
    total: number;
    by_status: Record<string, number>;
  };
  residents: {
    total: number;
    active: number;
    by_gender: Record<string, number>;
    by_religion: Record<string, number>;
    by_education: Record<string, number>;
    by_relationship: Record<string, number>;
    by_marital_status: Record<string, number>;
    age_groups: { balita: number; anak: number; produktif: number; lansia: number };
    needs_verification: number;
  };
  generated_at: string;
}

export interface FinanceReport {
  range: { from: string; to: string };
  totals: { billed: number; paid: number; outstanding: number };
  by_type: {
    id: string;
    name: string;
    billing_unit: string;
    frequency: string;
    billed: number;
    paid: number;
    outstanding: number;
  }[];
  monthly: {
    period: string;
    label: string;
    billed: number;
    paid: number;
    outstanding: number;
  }[];
  status_counts: Record<string, number>;
  payment_methods: { method: string; count: number; total: number }[];
  generated_at: string;
}

export interface SocialReport {
  assessments: {
    total: number;
    households: number;
    by_verification: Record<string, number>;
    deciles: { decile: number | null; total: number }[];
    recent: {
      id: string;
      decile: number | null;
      source: string;
      assessed_at: string;
      verification_status: string;
      head_name: string | null;
      resident_name: string | null;
      recorded_by: string | null;
    }[];
  };
  pkh: {
    total: number;
    by_status: Record<string, number>;
  };
  disclaimer: string;
  generated_at: string;
}

export interface ImportPreviewRow {
    line: number;
    data: {
      nik?: string;
      nama_lengkap?: string;
      jenis_kelamin?: string;
      nomor_kk?: string;
      alamat?: string;
      hubungan_keluarga?: string;
      rt?: string;
      rw?: string;
      desa?: string;
      status?: string;
    };
    errors: string[];
    warnings?: string[];
  }

export interface ImportPreview {
  summary: { total: number; valid: number; invalid: number };
  rows: ImportPreviewRow[];
}

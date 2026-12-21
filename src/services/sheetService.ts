import { supabase, getSupabaseCredentials } from './supabaseClient';

export interface Transaction {
  timestamp: string;
  transactionId: string;
  date: string;
  lot: string;
  bags: number;
  rate: number;
  subUserRate?: number;
  totalValue: number;
  agent: string;
  mark: string;
  weight: string;
  rateReason?: string;
  lockedBy?: string;
  subUrl?: string;
  subUserName?: string;
  subUserTimestamp?: string;
  grossWeight?: number;
  bagsWeight?: number;
  netWeight?: number;
  calculatedAmount?: number;
  storageType?: 'AC' | 'NON AC' | string;
  coldStorageName?: string;
  weightImage?: string;
  previousDate?: string;
}

export interface PattiLotItem {
  transactionId: string;
  lot: string;
  mark: string;
  name: string;
  coldStorage?: string;
  rate: number;
  quintals: number;
  bags: number;
  amount: number;
}

export interface PattiExpenseItem {
  id: string;
  label: string;
  amount: number;
  note?: string;
}

export interface PattiRecord {
  id: string;
  subUrl: string;
  coldStorageName: string;
  date: string;
  bondNumber: string;
  khana: string;
  bagCostPerBag: number;
  totalExpenses: number;
  expenses?: PattiExpenseItem[];
  lorryFreightKmm?: number;
  lorryFreightCl?: number;
  rdPerBag?: number;
  hamaliPerBag?: number;
  localTransportPerBag?: number;
  showColdColumn?: boolean;
  items: PattiLotItem[];
  createdAt: string;
  updatedAt: string;
}

export interface TenantConfig {
  subUrl: string; // e.g. "/BRT/" or "/BRT/Test1/"
  companyName?: string; // Company / Business name (e.g. "BRT Spices", "AgroSync Logistics")
  sheetUrl: string; // Left for backwards compatibility
  ownerId: string; // Owner username
  ownerPassword: string; // Owner password
  subUsers: string[]; // Sub-user names
  subUserPasswords?: { [username: string]: any }; // Sub-user passwords and master data
  marks: string[]; // Allowed marks
  agents?: string[]; // Commission agents
  coldStorages?: string[]; // Cold storage facilities
  fullLink?: string; // Full sub URL link
  bagCost?: number;
  taram?: number;
}

const SCRIPT_URL_KEY = 'agrosync_script_url';
const TENANTS_STORAGE_KEY = 'agrosync_tenants_config';

const DEFAULT_TENANTS: TenantConfig[] = [
  {
    subUrl: '/BRT/',
    companyName: 'BRT Spices',
    sheetUrl: '',
    ownerId: 'BRT',
    ownerPassword: '1234',
    subUsers: ['Ramesh', 'Suresh', 'Patel', 'BVB'],
    subUserPasswords: { Ramesh: '1234', Suresh: '1234', Patel: '1234', BVB: '1234' },
    marks: ['BRT', 'RS', 'TS', 'DV', 'BVB'],
    agents: ['Ramesh Kumar', 'Suresh & Sons', 'Patel Agro', 'BVB Agencies'],
    coldStorages: ['Balaji Cold Storage', 'Royal Agro Cold Storage'],
    fullLink: ''
  },
  {
    subUrl: '/Spicelink/',
    companyName: 'Spice Link',
    sheetUrl: '',
    ownerId: 'Spicelink',
    ownerPassword: '1234',
    subUsers: ['BRT', 'Ramesh', 'Suresh', 'Patel', 'BVB'],
    subUserPasswords: { BRT: '1234', Ramesh: '1234', Suresh: '1234', Patel: '1234', BVB: '1234' },
    marks: ['AGRO', 'BRT', 'RS', 'TS', 'DV', 'BVB'],
    agents: ['Ramesh Kumar', 'Suresh & Sons', 'Patel Agro', 'BVB Agencies'],
    coldStorages: ['Balaji Cold Storage', 'Royal Agro Cold Storage'],
    fullLink: ''
  },
  {
    subUrl: '/Agro/',
    companyName: 'Agro Logistics',
    sheetUrl: '',
    ownerId: 'Agro',
    ownerPassword: '1234',
    subUsers: ['BRT', 'Ramesh', 'Suresh', 'Patel', 'BVB'],
    subUserPasswords: { BRT: '1234', Ramesh: '1234', Suresh: '1234', Patel: '1234', BVB: '1234' },
    marks: ['AGRO', 'BRT', 'RS', 'TS', 'DV', 'BVB'],
    agents: ['Ramesh Kumar', 'Suresh & Sons', 'Patel Agro', 'BVB Agencies'],
    coldStorages: ['Balaji Cold Storage', 'Royal Agro Cold Storage'],
    fullLink: ''
  }
];

export function isSupabaseEnabled(): boolean {
  const { url, anonKey } = getSupabaseCredentials();
  return !!(url && anonKey);
}

export function isGoogleSheetsEnabled(): boolean {
  return isSupabaseEnabled();
}

export function getQueryParam(name: string): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  let val = searchParams.get(name);
  if (val) return val;

  const hash = window.location.hash;
  if (hash.includes('?')) {
    const hashSearch = hash.split('?')[1];
    const hashParams = new URLSearchParams(hashSearch);
    val = hashParams.get(name);
    if (val) return val;
  }
  return null;
}

export function getCurrentSubUrl(): string {
  const siteParam = getQueryParam('site');
  if (siteParam) {
    return normalizeSubUrl(siteParam);
  }

  const hash = window.location.hash;
  if (hash && hash.startsWith('#/')) {
    const cleanHash = hash.substring(1).split('?')[0];
    return normalizeSubUrl(cleanHash);
  }

  const path = window.location.pathname;
  return normalizeSubUrl(path);
}

export function normalizeSubUrl(path: string): string {
  let clean = path.trim().split('?')[0];
  if (!clean.startsWith('/')) {
    clean = '/' + clean;
  }
  if (!clean.endsWith('/')) {
    clean = clean + '/';
  }
  return clean;
}

export function getTenants(): TenantConfig[] {
  const data = localStorage.getItem(TENANTS_STORAGE_KEY);
  let parsed: TenantConfig[];
  if (!data) {
    parsed = DEFAULT_TENANTS;
  } else {
    try {
      parsed = JSON.parse(data);
    } catch (e) {
      parsed = DEFAULT_TENANTS;
    }
  }
  return parsed.map(t => {
    const subUserPasswords = t.subUserPasswords || {};
    const masterData = subUserPasswords._master_data || {};
    const bagCost = t.bagCost !== undefined ? t.bagCost : (masterData.bagCost !== undefined ? parseFloat(masterData.bagCost) : 25);
    const taram = t.taram !== undefined ? t.taram : (masterData.taram !== undefined ? parseFloat(masterData.taram) : 1.100);
    const companyName = t.companyName || masterData.companyName || '';
    const defaultStorages = ['Balaji Cold Storage', 'Royal Agro Cold Storage'];
    const coldStorages = (Array.isArray(t.coldStorages) && t.coldStorages.length > 0) 
      ? t.coldStorages 
      : (Array.isArray(masterData.coldStorages) && masterData.coldStorages.length > 0) 
        ? masterData.coldStorages 
        : defaultStorages;
    return {
      ...t,
      companyName,
      bagCost,
      taram,
      coldStorages
    };
  });
}

export function getCurrentTenant(): TenantConfig {
  const currentSubUrl = getCurrentSubUrl();
  const normalizedCurrent = normalizeSubUrl(currentSubUrl).toLowerCase();
  
  if (normalizedCurrent === '/admin/') {
    const list = getTenants();
    return list[0] || DEFAULT_TENANTS[0];
  }
  
  const tenants = getTenants();

  // 1. Strict exact match on normalized subUrl
  const match = tenants.find(t => normalizeSubUrl(t.subUrl).toLowerCase() === normalizedCurrent);
  if (match) {
    return {
      ...match,
      subUrl: normalizeSubUrl(match.subUrl)
    };
  }

  // 2. Slug match (in case of /BRT/ vs BRT)
  const currentSlug = normalizedCurrent.replace(/\//g, '');
  const slugMatch = tenants.find(t => normalizeSubUrl(t.subUrl).replace(/\//g, '').toLowerCase() === currentSlug);
  if (slugMatch) {
    return {
      ...slugMatch,
      subUrl: normalizeSubUrl(slugMatch.subUrl)
    };
  }
  
  // 3. Default root /docs/ launch routes to the Agro Logistics (/Agro/) portal (with Master Admin Login link)
  if (normalizedCurrent === '/' || normalizedCurrent === '/docs/' || normalizedCurrent.endsWith('/docs/')) {
    const agroTenant = tenants.find(t => normalizeSubUrl(t.subUrl).replace(/\//g, '').toLowerCase() === 'agro')
      || DEFAULT_TENANTS.find(t => normalizeSubUrl(t.subUrl).replace(/\//g, '').toLowerCase() === 'agro');
    if (agroTenant) {
      return {
        ...agroTenant,
        subUrl: normalizeSubUrl(agroTenant.subUrl)
      };
    }
  }

  // 4. Fallback for custom unconfigured dynamic path: create an isolated dedicated tenant
  if (normalizedCurrent !== '/' && normalizedCurrent !== '/admin/') {
    const branchName = currentSlug.toUpperCase() || 'BRANCH';
    return {
      subUrl: normalizeSubUrl(currentSubUrl),
      sheetUrl: '',
      ownerId: branchName,
      ownerPassword: '1234',
      subUsers: [],
      subUserPasswords: {},
      marks: [branchName],
      agents: [],
      coldStorages: ['Balaji Cold Storage', 'Royal Agro Cold Storage'],
      fullLink: `${window.location.origin}${window.location.pathname}#${normalizeSubUrl(currentSubUrl)}`,
      bagCost: 25,
      taram: 1.100
    };
  }

  return tenants[0] || DEFAULT_TENANTS[0];
}

export function getScriptUrl(): string {
  const localUrl = localStorage.getItem(SCRIPT_URL_KEY);
  if (localUrl) return localUrl;
  
  const tenant = getCurrentTenant();
  if (tenant && tenant.sheetUrl) {
    return tenant.sheetUrl;
  }
  
  return (import.meta.env.VITE_SCRIPT_URL as string) || '';
}

export function setScriptUrl(url: string): void {
  localStorage.setItem(SCRIPT_URL_KEY, url);
  const tenants = getTenants();
  tenants.forEach(t => {
    t.sheetUrl = url;
  });
  saveTenants(tenants);
}

export async function syncBranchesToSheet(tenants: TenantConfig[]): Promise<{ success: boolean; message: string }> {
  if (!isSupabaseEnabled()) {
    return { success: false, message: 'Supabase credentials not configured' };
  }

  try {
    const rows = tenants.map(t => {
      const passwords = { ...(t.subUserPasswords || {}) };
      passwords._master_data = {
        bagCost: t.bagCost ?? 25,
        taram: t.taram ?? 1.100,
        companyName: t.companyName || '',
        coldStorages: t.coldStorages || []
      };
      return {
        sub_url: t.subUrl,
        company_name: t.companyName || '',
        owner_id: t.ownerId,
        owner_password: t.ownerPassword,
        sub_users: t.subUsers || [],
        sub_user_passwords: passwords,
        marks: t.marks || [],
        agents: t.agents || [],
        cold_storages: t.coldStorages || [],
        full_link: t.fullLink || '',
        bag_cost: t.bagCost ?? 25,
        taram: t.taram ?? 1.100
      };
    });

    let { error } = await supabase
      .from('tenants')
      .upsert(rows);

    if (error && error.message && (
      error.message.includes('company_name') || 
      error.message.includes('bag_cost') || 
      error.message.includes('taram') ||
      error.message.includes('cold_storages')
    )) {
      const fallbackRows = rows.map(({ company_name, bag_cost, taram, cold_storages, ...rest }: any) => rest);
      const res = await supabase.from('tenants').upsert(fallbackRows);
      error = res.error;
    }

    if (error) {
      throw new Error(error.message);
    }
    return { success: true, message: 'Branches synced to Supabase successfully' };
  } catch (error) {
    console.error('Failed to sync branches with Supabase:', error);
    return { success: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export async function saveTenants(tenants: TenantConfig[]): Promise<{ success: boolean; message: string }> {
  tenants.forEach(t => {
    t.fullLink = `${window.location.origin}${window.location.pathname}#${t.subUrl}`;
  });
  localStorage.setItem(TENANTS_STORAGE_KEY, JSON.stringify(tenants));
  
  try {
    const res = await syncBranchesToSheet(tenants);
    if (!res.success) {
      console.warn('Background tenant sync warned:', res.message);
    } else {
      console.log('Background tenant sync success:', res.message);
    }
    return res;
  } catch (err: any) {
    console.error('Background tenant sync error:', err);
    return { success: false, message: err?.message || String(err) };
  }
}

export async function deleteBranch(subUrl: string): Promise<{ success: boolean; message: string }> {
  const normalized = normalizeSubUrl(subUrl);
  const normalizedLower = normalized.toLowerCase();
  
  const currentTenants = getTenants();
  const updatedTenants = currentTenants.filter(t => normalizeSubUrl(t.subUrl).toLowerCase() !== normalizedLower);
  
  if (currentTenants.length <= 1) {
    return { 
      success: false, 
      message: 'Cannot delete this branch profile. At least one branch must remain active in the system.' 
    };
  }
  
  // 1. Update localStorage immediately
  localStorage.setItem(TENANTS_STORAGE_KEY, JSON.stringify(updatedTenants));
  
  // 2. Clean up local cached transactions for this branch
  try {
    const txKey = `agrosync_transactions_${normalized.replace(/\//g, '_')}`;
    localStorage.removeItem(txKey);
  } catch (e) {
    console.warn('Failed to clear branch local tx cache:', e);
  }
  
  // 3. Delete from Supabase Database if enabled
  if (isSupabaseEnabled()) {
    try {
      // Delete from tenants table in Supabase (matching case-insensitively)
      const { error: dbError } = await supabase
        .from('tenants')
        .delete()
        .ilike('sub_url', normalized);

      if (dbError) {
        console.error('Failed to delete branch from Supabase:', dbError);
        return { 
          success: false, 
          message: `Branch removed locally, but Supabase error: ${dbError.message}` 
        };
      }

      // Also clean up any associated transactions in Supabase for this branch
      try {
        await supabase
          .from('transactions')
          .delete()
          .ilike('sub_url', normalized);
      } catch (txErr) {
        console.warn('Branch transactions cleanup in Supabase note:', txErr);
      }

      console.log(`Branch ${normalized} deleted successfully from Supabase.`);
      return { 
        success: true, 
        message: `Branch "${normalized}" permanently deleted from system and Supabase database.` 
      };
    } catch (err: any) {
      console.error('Error deleting branch from Supabase:', err);
      return { success: false, message: err?.message || 'Error deleting branch from Supabase' };
    }
  }

  return { success: true, message: `Branch "${normalized}" deleted successfully.` };
}

const TRANSACTION_BASE_COLUMNS =
  'transaction_id,timestamp,date,lot,bags,rate,sub_user_rate,total_value,agent,mark,weight,rate_reason,locked_by,sub_url,sub_user_name,sub_user_timestamp,gross_weight,bags_weight,net_weight,calculated_amount' as const;
const TRANSACTION_LIST_COLUMNS_NO_PREV =
  'transaction_id,timestamp,date,lot,bags,rate,sub_user_rate,total_value,agent,mark,weight,rate_reason,locked_by,sub_url,sub_user_name,sub_user_timestamp,gross_weight,bags_weight,net_weight,calculated_amount,storage_type,cold_storage_name' as const;
const TRANSACTION_LIST_COLUMNS =
  'transaction_id,timestamp,date,lot,bags,rate,sub_user_rate,total_value,agent,mark,weight,rate_reason,locked_by,sub_url,sub_user_name,sub_user_timestamp,gross_weight,bags_weight,net_weight,calculated_amount,storage_type,cold_storage_name,previous_date' as const;

function getModifiedDatesStorageKey(): string {
  const tenant = getCurrentTenant();
  const slug = tenant.subUrl.replace(/\//g, '').toLowerCase() || 'default';
  return `agrosync_modified_dates_${slug}`;
}

function getModifiedDatesMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(getModifiedDatesStorageKey());
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setModifiedDateEntry(
  oldTransactionId: string,
  newTransactionId: string,
  previousDate?: string
): void {
  try {
    const map = getModifiedDatesMap();
    if (oldTransactionId && oldTransactionId !== newTransactionId) {
      delete map[oldTransactionId];
    }
    if (previousDate) {
      map[newTransactionId] = previousDate;
    } else {
      delete map[newTransactionId];
    }
    localStorage.setItem(getModifiedDatesStorageKey(), JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

let inFlightTenantsFetch: Promise<{ success: boolean; tenants: TenantConfig[]; message?: string }> | null = null;

export function fetchTenantsFromSupabase(): Promise<{ success: boolean; tenants: TenantConfig[]; message?: string }> {
  if (!isSupabaseEnabled()) {
    return Promise.resolve({ success: false, tenants: getTenants(), message: 'Supabase credentials not configured' });
  }

  if (inFlightTenantsFetch) {
    return inFlightTenantsFetch;
  }

  inFlightTenantsFetch = (async () => {
    try {
      const { data: tenantData, error: tenantError } = await supabase
        .from('tenants')
        .select('*');

      if (tenantError) {
        throw new Error(tenantError.message);
      }

      if (tenantData && tenantData.length > 0) {
        const mappedTenants: TenantConfig[] = tenantData.map(t => {
          const subUserPasswords = t.sub_user_passwords || {};
          const masterData = subUserPasswords._master_data || {};
          const bagCost = t.bag_cost !== undefined && t.bag_cost !== null
            ? Number(t.bag_cost)
            : (masterData.bagCost !== undefined ? parseFloat(masterData.bagCost) : 25);
          const taram = t.taram !== undefined && t.taram !== null
            ? Number(t.taram)
            : (masterData.taram !== undefined ? parseFloat(masterData.taram) : 1.100);
          const companyName = t.company_name || masterData.companyName || '';
          const defaultStorages = ['Balaji Cold Storage', 'Royal Agro Cold Storage'];
          const coldStorages = (Array.isArray(t.cold_storages) && t.cold_storages.length > 0)
            ? t.cold_storages 
            : (Array.isArray(masterData.coldStorages) && masterData.coldStorages.length > 0)
              ? masterData.coldStorages 
              : defaultStorages;
          return {
            subUrl: t.sub_url,
            companyName,
            sheetUrl: '',
            ownerId: t.owner_id,
            ownerPassword: t.owner_password,
            subUsers: t.sub_users || [],
            subUserPasswords: t.sub_user_passwords || {},
            marks: t.marks || [],
            agents: t.agents || [],
            coldStorages,
            fullLink: t.full_link || '',
            bagCost,
            taram
          };
        });
        localStorage.setItem(TENANTS_STORAGE_KEY, JSON.stringify(mappedTenants));
        mappedTenants.forEach(t => {
          const remotePattis = t.subUserPasswords?._pattis;
          if (Array.isArray(remotePattis)) {
            const slug = normalizeSubUrl(t.subUrl).replace(/\//g, '').toLowerCase() || 'default';
            localStorage.setItem(`agrosync_pattis_${slug}`, JSON.stringify(remotePattis));
          }
        });
        notifyPattisUpdated();
        return { success: true, tenants: mappedTenants };
      }

      // If Supabase table is completely empty, sync local tenants to Supabase
      const local = getTenants();
      await syncBranchesToSheet(local);
      return { success: true, tenants: local };
    } catch (err: any) {
      console.error('Failed to fetch tenants from Supabase:', err);
      return { success: false, tenants: getTenants(), message: err?.message || String(err) };
    } finally {
      inFlightTenantsFetch = null;
    }
  })();

  return inFlightTenantsFetch;
}

export async function updateBranchConfiguration(
  subUrl: string,
  updatedData: Partial<TenantConfig>
): Promise<{ success: boolean; message: string }> {
  const tenants = getTenants();
  const normalized = normalizeSubUrl(subUrl).toLowerCase();
  const index = tenants.findIndex(t => normalizeSubUrl(t.subUrl).toLowerCase() === normalized);
  
  if (index === -1) {
    const newT: TenantConfig = {
      subUrl: normalizeSubUrl(subUrl),
      companyName: updatedData.companyName || '',
      sheetUrl: '',
      ownerId: updatedData.ownerId || 'Owner',
      ownerPassword: updatedData.ownerPassword || '1234',
      subUsers: updatedData.subUsers || [],
      subUserPasswords: updatedData.subUserPasswords || {},
      marks: updatedData.marks || [],
      agents: updatedData.agents || [],
      coldStorages: updatedData.coldStorages || [],
      bagCost: updatedData.bagCost ?? 25,
      taram: updatedData.taram ?? 1.100
    };
    tenants.push(newT);
  } else {
    const existingPasswords = tenants[index].subUserPasswords || {};
    const mergedPasswords = updatedData.subUserPasswords
      ? {
          ...(existingPasswords._master_data ? { _master_data: existingPasswords._master_data } : {}),
          ...(existingPasswords._pattis ? { _pattis: existingPasswords._pattis } : {}),
          ...updatedData.subUserPasswords
        }
      : existingPasswords;
    tenants[index] = {
      ...tenants[index],
      ...updatedData,
      subUserPasswords: mergedPasswords
    };
  }

  return await saveTenants(tenants);
}

function getTransactionsStorageKey(): string {
  const tenant = getCurrentTenant();
  const slug = tenant.subUrl.replace(/\//g, '').toLowerCase() || 'default';
  return `agrosync_transactions_${slug}`;
}

export function getMockTransactions(): Transaction[] {
  const key = getTransactionsStorageKey();
  const data = localStorage.getItem(key);
  if (!data) {
    return [];
  }
  try {
    const list: Transaction[] = JSON.parse(data);
    const tenant = getCurrentTenant();
    const currentSlug = tenant.subUrl.replace(/\//g, '').toLowerCase();
    return list.filter(tx => {
      if (!tx.subUrl) return false;
      return tx.subUrl.replace(/\//g, '').toLowerCase() === currentSlug;
    });
  } catch (e) {
    return [];
  }
}

function saveMockTransactions(txs: Transaction[]): void {
  const key = getTransactionsStorageKey();
  const tenant = getCurrentTenant();
  const currentSlug = tenant.subUrl.replace(/\//g, '').toLowerCase();
  const filtered = txs.filter(tx => {
    if (!tx.subUrl) return true;
    return tx.subUrl.replace(/\//g, '').toLowerCase() === currentSlug;
  });
  localStorage.setItem(key, JSON.stringify(filtered));
}

export function getShortAgentName(name: string): string {
  const clean = name.trim().replace(/[^a-zA-Z\s]/g, '').toUpperCase();
  const words = clean.split(/\s+/);
  if (words.length >= 2 && words[0].length > 0 && words[1].length > 0) {
    return (words[0].substring(0, 2) + words[1].substring(0, 2)).substring(0, 4);
  }
  return clean.substring(0, 3);
}

export function normalizeDateParts(dateStr: string): { yyyy: string; mm: string; dd: string; formatted: string } {
  if (!dateStr) return { yyyy: '', mm: '', dd: '', formatted: '' };
  const clean = dateStr.trim();
  // Standard ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [yyyy, mm, dd] = clean.split('-');
    return { yyyy, mm, dd, formatted: clean };
  }
  // Localized DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) {
    const [dd, mm, yyyy] = clean.split('-');
    return { yyyy, mm, dd, formatted: `${yyyy}-${mm}-${dd}` };
  }
  // Localized DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) {
    const [dd, mm, yyyy] = clean.split('/');
    return { yyyy, mm, dd, formatted: `${yyyy}-${mm}-${dd}` };
  }
  // Standard ISO with slashes YYYY/MM/DD
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(clean)) {
    const [yyyy, mm, dd] = clean.split('/');
    return { yyyy, mm, dd, formatted: `${yyyy}-${mm}-${dd}` };
  }
  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return {
        yyyy: parts[0],
        mm: parts[1].padStart(2, '0'),
        dd: parts[2].padStart(2, '0'),
        formatted: `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`
      };
    }
    if (parts[2].length === 4) {
      return {
        yyyy: parts[2],
        mm: parts[1].padStart(2, '0'),
        dd: parts[0].padStart(2, '0'),
        formatted: `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
      };
    }
  }
  return { yyyy: '', mm: '', dd: '', formatted: clean };
}

export function mapDbTransactionRow(
  item: any,
  fallbackSubUrl: string,
  defaultMark: string,
  cachedWeightImage?: string,
  cachedPreviousDate?: string
): Transaction {
  const bags = parseInt(item.bags || '0', 10);
  const rate = parseFloat(item.rate || '0');
  const subUserRate =
    item.sub_user_rate !== undefined && item.sub_user_rate !== null && item.sub_user_rate !== ''
      ? parseFloat(item.sub_user_rate)
      : undefined;
  const isTxPending =
    !item.sub_user_name ||
    !String(item.sub_user_name).trim() ||
    String(item.sub_user_name).toLowerCase() === 'pending' ||
    !item.weight ||
    !String(item.weight).trim();
  const rawTotal = parseFloat(String(item.total_value || '0'));
  const totalValue = isTxPending ? 0 : rawTotal > 0 ? rawTotal : bags * (subUserRate || rate);

  return {
    timestamp: item.timestamp || new Date().toISOString(),
    transactionId: item.transaction_id || '',
    date: String(item.date || ''),
    lot: item.lot !== undefined && item.lot !== null ? item.lot.toString() : '0',
    bags,
    rate,
    subUserRate,
    totalValue,
    agent: item.agent || '',
    mark: item.mark || defaultMark || 'BRT',
    weight: item.weight || '',
    rateReason: item.rate_reason || '',
    lockedBy: item.locked_by || '',
    subUrl: item.sub_url || fallbackSubUrl,
    subUserName: item.sub_user_name || '',
    subUserTimestamp: item.sub_user_timestamp || '',
    grossWeight: item.gross_weight ? parseFloat(String(item.gross_weight)) : undefined,
    bagsWeight: item.bags_weight ? parseFloat(String(item.bags_weight)) : undefined,
    netWeight: item.net_weight ? parseFloat(String(item.net_weight)) : undefined,
    calculatedAmount: item.calculated_amount ? parseFloat(String(item.calculated_amount)) : undefined,
    storageType: item.storage_type || item.storageType || 'NON AC',
    coldStorageName:
      item.storage_type === 'AC' || item.storageType === 'AC'
        ? item.cold_storage_name || item.coldStorageName || ''
        : '',
    weightImage: item.weight_image || item.weightImage || cachedWeightImage || undefined,
    previousDate: item.previous_date || item.previousDate || cachedPreviousDate || undefined
  };
}

export function upsertLocalTransactionCache(tx: Transaction): void {
  const txs = getMockTransactions();
  const cleanId = (tx.transactionId || '').trim().toLowerCase();
  const idx = txs.findIndex(t => (t.transactionId || '').trim().toLowerCase() === cleanId);
  const modifiedDates = getModifiedDatesMap();
  const resolvedPreviousDate = tx.previousDate || modifiedDates[tx.transactionId] || (idx >= 0 ? txs[idx].previousDate : undefined);
  const merged: Transaction = {
    ...(idx >= 0 ? txs[idx] : {}),
    ...tx,
    weightImage: tx.weightImage || (idx >= 0 ? txs[idx].weightImage : undefined),
    previousDate: resolvedPreviousDate
  };
  if (idx >= 0) {
    txs[idx] = merged;
  } else {
    txs.push(merged);
  }
  if (resolvedPreviousDate) {
    setModifiedDateEntry(tx.transactionId, tx.transactionId, resolvedPreviousDate);
  }
  saveMockTransactions(txs);
}

export function removeLocalTransactionCache(transactionId: string): void {
  const txs = getMockTransactions();
  const cleanId = (transactionId || '').trim().toLowerCase();
  const filtered = txs.filter(t => (t.transactionId || '').trim().toLowerCase() !== cleanId);
  setModifiedDateEntry(transactionId, '', undefined);
  saveMockTransactions(filtered);
}

export async function fetchTransactionWeightImage(transactionId: string): Promise<string | null> {
  if (!isSupabaseEnabled() || !transactionId) return null;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('weight_image')
      .eq('transaction_id', transactionId)
      .maybeSingle();

    if (error || !data) return null;
    const img = (data as { weight_image?: string | null }).weight_image || null;
    if (img) {
      const cached = getMockTransactions();
      const idx = cached.findIndex(t => t.transactionId === transactionId);
      if (idx >= 0) {
        cached[idx].weightImage = img;
        saveMockTransactions(cached);
      }
    }
    return img;
  } catch {
    return null;
  }
}

export async function fetchTransactions(options?: {
  includeImages?: boolean;
  syncTenants?: boolean;
}): Promise<Transaction[]> {
  const currentTenant = getCurrentTenant();
  const includeImages = options?.includeImages ?? false;
  const syncTenants = options?.syncTenants ?? false;

  if (!isSupabaseEnabled()) {
    return getMockTransactions();
  }

  try {
    if (syncTenants) {
      await fetchTenantsFromSupabase();
    }

    // Fetch Transactions from Supabase STRICTLY for this sub route
    const currentSubUrl = normalizeSubUrl(currentTenant.subUrl);
    const subUrlWithoutSlash = currentSubUrl.endsWith('/') ? currentSubUrl.slice(0, -1) : currentSubUrl;
    const rawSubSlug = currentSubUrl.replace(/\//g, '');
    const subFilter = `sub_url.ilike.${currentSubUrl},sub_url.ilike.${subUrlWithoutSlash},sub_url.eq.${rawSubSlug}`;

    let data: any[] | null = null;
    let error: { message?: string } | null = null;

    if (includeImages) {
      const res = await supabase.from('transactions').select('*').or(subFilter);
      data = res.data;
      error = res.error;
    } else {
      const res = await supabase.from('transactions').select(TRANSACTION_LIST_COLUMNS).or(subFilter);
      data = res.data;
      error = res.error;

      if (
        error?.message &&
        error.message.includes('previous_date')
      ) {
        const noPrevRes = await supabase
          .from('transactions')
          .select(TRANSACTION_LIST_COLUMNS_NO_PREV)
          .or(subFilter);
        data = noPrevRes.data;
        error = noPrevRes.error;
      }

      if (
        error?.message &&
        (error.message.includes('storage_type') || error.message.includes('cold_storage_name'))
      ) {
        const fallbackRes = await supabase
          .from('transactions')
          .select(TRANSACTION_BASE_COLUMNS)
          .or(subFilter);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }
    }

    if (error) {
      throw new Error(error.message);
    }

    if (!data || data.length === 0) {
      return getMockTransactions();
    }

    const currentSlug = rawSubSlug.toLowerCase();
    const defaultMark = currentTenant.marks[0] || 'BRT';

    // Preserve any locally cached scale photos & previous modified dates when list query omits them
    const cachedImageMap = new Map<string, string>();
    const cachedPrevDateMap = new Map<string, string>(Object.entries(getModifiedDatesMap()));
    for (const cachedTx of getMockTransactions()) {
      if (!includeImages && cachedTx.weightImage) {
        cachedImageMap.set(cachedTx.transactionId, cachedTx.weightImage);
      }
      if (cachedTx.previousDate && !cachedPrevDateMap.has(cachedTx.transactionId)) {
        cachedPrevDateMap.set(cachedTx.transactionId, cachedTx.previousDate);
      }
    }

    const formatted: Transaction[] = (data || [])
      .map((item: any) =>
        mapDbTransactionRow(
          item,
          currentSubUrl,
          defaultMark,
          cachedImageMap.get(item.transaction_id),
          cachedPrevDateMap.get(item.transaction_id)
        )
      )
      // Absolute guarantee: filter strictly by current sub route slug in memory
      .filter((tx: Transaction) => {
        if (!tx.subUrl) return false;
        const txSlug = tx.subUrl.replace(/\//g, '').toLowerCase();
        return txSlug === currentSlug;
      });

    saveMockTransactions(formatted);
    return formatted;
  } catch (error) {
    console.error('Failed fetching from Supabase, falling back to local DB cache:', error);
    return getMockTransactions();
  }
}

export async function syncAllToSupabase(): Promise<{ success: boolean; message: string; count?: number }> {
  if (!isSupabaseEnabled()) {
    return { success: false, message: 'Supabase credentials not configured. Please paste your Supabase URL & Key.' };
  }

  try {
    const tenants = getTenants();
    await syncBranchesToSheet(tenants);

    const localTxs = getMockTransactions();
    if (localTxs.length === 0) {
      return { success: true, message: 'Connected to Supabase. No local transactions to sync.', count: 0 };
    }

    const currentTenant = getCurrentTenant();
    const rows = localTxs.map(tx => ({
      transaction_id: tx.transactionId,
      timestamp: tx.timestamp || new Date().toISOString(),
      date: tx.date,
      lot: String(tx.lot || '0'),
      bags: Number(tx.bags) || 0,
      rate: Number(tx.rate) || 0,
      sub_user_rate: tx.subUserRate !== undefined && tx.subUserRate !== null && !isNaN(Number(tx.subUserRate)) ? Number(tx.subUserRate) : null,
      total_value: (!tx.subUserName || !String(tx.subUserName).trim() || String(tx.subUserName).toLowerCase() === 'pending' || !tx.weight || !String(tx.weight).trim())
        ? 0 
        : (Number(tx.totalValue) || (Number(tx.bags) * (Number(tx.subUserRate) || Number(tx.rate)))),
      agent: tx.agent || '',
      mark: tx.mark || currentTenant.marks[0] || 'BRT',
      weight: tx.weight || '',
      rate_reason: tx.rateReason || '',
      locked_by: tx.lockedBy || '',
      sub_url: normalizeSubUrl(tx.subUrl || currentTenant.subUrl),
      sub_user_name: tx.subUserName || null,
      sub_user_timestamp: tx.subUserTimestamp || null,
      gross_weight: tx.grossWeight !== undefined && tx.grossWeight !== null ? Number(tx.grossWeight) : null,
      bags_weight: tx.bagsWeight !== undefined && tx.bagsWeight !== null ? Number(tx.bagsWeight) : null,
      net_weight: tx.netWeight !== undefined && tx.netWeight !== null ? Number(tx.netWeight) : null,
      calculated_amount: tx.calculatedAmount !== undefined && tx.calculatedAmount !== null ? Number(tx.calculatedAmount) : null,
      storage_type: tx.storageType || 'NON AC',
      cold_storage_name: tx.storageType === 'AC' ? (tx.coldStorageName || '') : ''
    }));

    let { error } = await supabase
      .from('transactions')
      .upsert(rows, { onConflict: 'transaction_id' });

    if (error && error.message && (
      error.message.includes('storage_type') || 
      error.message.includes('cold_storage_name')
    )) {
      const fallbackRows = rows.map(({ storage_type, cold_storage_name, ...rest }: any) => rest);
      const res = await supabase.from('transactions').upsert(fallbackRows, { onConflict: 'transaction_id' });
      error = res.error;
    }

    if (error) {
      throw new Error(error.message);
    }

    return { 
      success: true, 
      message: `Successfully synced ${rows.length} transactions to Supabase!`, 
      count: rows.length 
    };
  } catch (error: any) {
    console.error('Failed to sync all data to Supabase:', error);
    return { 
      success: false, 
      message: error?.message || 'Failed to sync data to Supabase. Check SQL tables and RLS policies.' 
    };
  }
}

export async function addTransaction(
  tx: Omit<Transaction, 'totalValue'>
): Promise<{ success: boolean; message: string; data?: Transaction }> {
  const tenant = getCurrentTenant();
  const normalizedSubUrl = normalizeSubUrl(tenant.subUrl);
  const isPending = !tx.weight || !String(tx.weight).trim() || !tx.subUserName || !String(tx.subUserName).trim();
  const totalValue = isPending ? 0 : (tx.bags * tx.rate);
  const newTx: Transaction = {
    ...tx,
    subUrl: normalizedSubUrl,
    totalValue
  };

  if (!isSupabaseEnabled()) {
    const txs = getMockTransactions();
    if (txs.some(t => t.transactionId === newTx.transactionId)) {
      return { success: false, message: 'Transaction ID already exists locally' };
    }
    txs.push(newTx);
    saveMockTransactions(txs);
    return { success: true, message: 'Added to local database (Mock Mode)', data: newTx };
  }

  try {
    const supabaseRow = {
      transaction_id: newTx.transactionId,
      timestamp: newTx.timestamp || new Date().toISOString(),
      date: newTx.date,
      lot: String(newTx.lot || '0'),
      bags: Number(newTx.bags) || 0,
      rate: Number(newTx.rate) || 0,
      sub_user_rate: newTx.subUserRate !== undefined && newTx.subUserRate !== null && !isNaN(Number(newTx.subUserRate)) ? Number(newTx.subUserRate) : null,
      total_value: isPending ? 0 : (Number(newTx.totalValue) || (Number(newTx.bags) * (Number(newTx.subUserRate) || Number(newTx.rate)))),
      agent: newTx.agent,
      mark: newTx.mark,
      weight: newTx.weight || '',
      rate_reason: newTx.rateReason || '',
      locked_by: newTx.lockedBy || '',
      sub_url: newTx.subUrl,
      sub_user_name: newTx.subUserName || null,
      sub_user_timestamp: newTx.subUserTimestamp || null,
      gross_weight: newTx.grossWeight !== undefined && newTx.grossWeight !== null ? Number(newTx.grossWeight) : null,
      bags_weight: newTx.bagsWeight !== undefined && newTx.bagsWeight !== null ? Number(newTx.bagsWeight) : null,
      net_weight: newTx.netWeight !== undefined && newTx.netWeight !== null ? Number(newTx.netWeight) : null,
      calculated_amount: newTx.calculatedAmount !== undefined && newTx.calculatedAmount !== null ? Number(newTx.calculatedAmount) : null,
      storage_type: newTx.storageType || 'NON AC',
      cold_storage_name: newTx.storageType === 'AC' ? (newTx.coldStorageName || '').trim() : '',
      weight_image: newTx.weightImage || null
    };

    let { error } = await supabase
      .from('transactions')
      .upsert(supabaseRow, { onConflict: 'transaction_id' });

    if (error && error.message && (
      error.message.includes('storage_type') || 
      error.message.includes('cold_storage_name') ||
      error.message.includes('weight_image')
    )) {
      const { storage_type, cold_storage_name, weight_image, ...fallbackRow } = supabaseRow;
      const res = await supabase.from('transactions').upsert(fallbackRow, { onConflict: 'transaction_id' });
      error = res.error;
    }

    if (error) {
      throw new Error(error.message);
    }

    const txs = getMockTransactions();
    const existingIndex = txs.findIndex(t => t.transactionId === newTx.transactionId);
    if (existingIndex >= 0) {
      txs[existingIndex] = newTx;
    } else {
      txs.push(newTx);
    }
    saveMockTransactions(txs);
    return { success: true, message: 'Saved and synced to Supabase Ledger', data: newTx };
  } catch (error: any) {
    console.error('Failed to sync with Supabase:', error);
    const txs = getMockTransactions();
    const existingIndex = txs.findIndex(t => t.transactionId === newTx.transactionId);
    if (existingIndex >= 0) {
      txs[existingIndex] = newTx;
    } else {
      txs.push(newTx);
    }
    saveMockTransactions(txs);
    return { 
      success: false, 
      message: `Supabase Error: ${error?.message || 'Sync failed'}. (Saved in browser cache).`, 
      data: newTx 
    };
  }
}

export async function updateWeight(
  transactionId: string,
  weight?: string,
  subUserRate?: number,
  rateReason?: string,
  bags?: number,
  mark?: string,
  totalValue?: number,
  lockedBy?: string,
  subUserName?: string,
  subUserTimestamp?: string,
  grossWeight?: number,
  bagsWeight?: number,
  netWeight?: number,
  calculatedAmount?: number,
  weightImage?: string
): Promise<{ success: boolean; message: string; data?: Transaction }> {
  const applyLocalPatch = (txs: Transaction[], idx: number): Transaction => {
    if (weight !== undefined && weight !== null) txs[idx].weight = weight;
    if (bags !== undefined && bags !== null) txs[idx].bags = bags;
    if (subUserRate !== undefined && subUserRate !== null) txs[idx].subUserRate = subUserRate;
    if (mark !== undefined && mark !== null) txs[idx].mark = mark;
    txs[idx].totalValue =
      totalValue !== undefined ? totalValue : txs[idx].bags * (txs[idx].subUserRate || txs[idx].rate);
    txs[idx].rateReason = rateReason || '';
    if (lockedBy !== undefined && lockedBy !== null) txs[idx].lockedBy = lockedBy;
    if (subUserName !== undefined && subUserName !== null) txs[idx].subUserName = subUserName;
    if (subUserTimestamp !== undefined && subUserTimestamp !== null) txs[idx].subUserTimestamp = subUserTimestamp;
    if (grossWeight !== undefined && grossWeight !== null) txs[idx].grossWeight = grossWeight;
    if (bagsWeight !== undefined && bagsWeight !== null) txs[idx].bagsWeight = bagsWeight;
    if (netWeight !== undefined && netWeight !== null) txs[idx].netWeight = netWeight;
    if (calculatedAmount !== undefined && calculatedAmount !== null) txs[idx].calculatedAmount = calculatedAmount;
    if (weightImage !== undefined && weightImage !== null) txs[idx].weightImage = weightImage;
    return txs[idx];
  };

  if (!isSupabaseEnabled()) {
    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    if (index !== -1) {
      const updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
      return { success: true, message: 'Ledger details updated in local database (Mock Mode)', data: updatedTx };
    }
    return { success: false, message: 'Transaction ID not found in local database' };
  }

  try {
    const updates: any = {};
    if (weight !== undefined && weight !== null) updates.weight = weight;
    if (bags !== undefined && bags !== null) updates.bags = bags;
    if (subUserRate !== undefined && subUserRate !== null) updates.sub_user_rate = subUserRate;
    if (mark !== undefined && mark !== null) updates.mark = mark;
    if (totalValue !== undefined && totalValue !== null) updates.total_value = totalValue;
    if (rateReason !== undefined && rateReason !== null) updates.rate_reason = rateReason;
    if (lockedBy !== undefined && lockedBy !== null) updates.locked_by = lockedBy;
    if (subUserName !== undefined && subUserName !== null) updates.sub_user_name = subUserName;
    if (subUserTimestamp !== undefined && subUserTimestamp !== null) updates.sub_user_timestamp = subUserTimestamp;
    if (grossWeight !== undefined && grossWeight !== null) updates.gross_weight = grossWeight;
    if (bagsWeight !== undefined && bagsWeight !== null) updates.bags_weight = bagsWeight;
    if (netWeight !== undefined && netWeight !== null) updates.net_weight = netWeight;
    if (calculatedAmount !== undefined && calculatedAmount !== null) updates.calculated_amount = calculatedAmount;
    if (weightImage !== undefined && weightImage !== null) updates.weight_image = weightImage;

    const runSupabaseUpdate = async (payload: any) => {
      const { error } = await supabase
        .from('transactions')
        .update(payload)
        .eq('transaction_id', transactionId);
      if (error) throw error;
    };

    try {
      await runSupabaseUpdate(updates);
    } catch (colErr: any) {
      if (colErr?.message && (
        colErr.message.includes('weight_image') || 
        colErr.message.includes('storage_type') || 
        colErr.message.includes('cold_storage_name')
      )) {
        const { weight_image, ...fallbackUpdates } = updates;
        await runSupabaseUpdate(fallbackUpdates);
      } else {
        throw colErr;
      }
    }

    // Sync state locally too
    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    let updatedTx: Transaction | undefined;
    if (index !== -1) {
      updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
    }

    return { success: true, message: 'Ledger details saved to Supabase', data: updatedTx };
  } catch (error) {
    console.error('Failed to update ledger in Supabase. Saving locally:', error);
    
    // Sync state locally as fallback
    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    if (index !== -1) {
      const updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
      return { success: true, message: 'Offline update: ledger details saved to local database', data: updatedTx };
    }
    return { success: false, message: 'Failed to update ledger (network error + local ID missing)' };
  }
}

/**
 * Update the owner rate (and recalculated totalValue / calculatedAmount) for an individual lot
 */
export async function updateOwnerRate(
  transactionId: string,
  newRate: number,
  newTotalValue?: number
): Promise<{ success: boolean; message: string; data?: Transaction }> {
  if (!Number.isFinite(newRate) || newRate <= 0) {
    return { success: false, message: 'Please enter a valid positive owner rate.' };
  }

  const applyLocalPatch = (txs: Transaction[], idx: number): Transaction => {
    txs[idx].rate = newRate;
    if (newTotalValue !== undefined && Number.isFinite(newTotalValue)) {
      txs[idx].totalValue = newTotalValue;
      txs[idx].calculatedAmount = newTotalValue;
    }
    return txs[idx];
  };

  if (!isSupabaseEnabled()) {
    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    if (index !== -1) {
      const updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
      return { success: true, message: 'Owner rate updated successfully.', data: updatedTx };
    }
    return { success: false, message: 'Transaction ID not found in local database.' };
  }

  try {
    const updates: Record<string, number> = { rate: newRate };
    if (newTotalValue !== undefined && Number.isFinite(newTotalValue)) {
      updates.total_value = newTotalValue;
      updates.calculated_amount = newTotalValue;
    }

    const { error } = await supabase
      .from('transactions')
      .update(updates)
      .eq('transaction_id', transactionId);
    if (error) throw error;

    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    let updatedTx: Transaction | undefined;
    if (index !== -1) {
      updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
    }

    return { success: true, message: 'Owner rate updated successfully.', data: updatedTx };
  } catch (error) {
    console.error('Failed to update owner rate in Supabase. Saving locally:', error);
    const txs = getMockTransactions();
    const index = txs.findIndex(t => t.transactionId === transactionId);
    if (index !== -1) {
      const updatedTx = applyLocalPatch(txs, index);
      saveMockTransactions(txs);
      return { success: true, message: 'Offline update: owner rate saved to local database.', data: updatedTx };
    }
    return { success: false, message: 'Failed to update owner rate.' };
  }
}

/**
 * Delete all recorded weights for a transaction, returning it to Pending weight status
 */
export async function deleteTransactionWeights(
  transactionId: string
): Promise<{ success: boolean; message: string; data?: Transaction }> {
  const clearLocalFields = (tx: Transaction): Transaction => ({
    ...tx,
    weight: '',
    subUserRate: undefined,
    totalValue: 0,
    rateReason: '',
    lockedBy: '',
    subUserName: '',
    subUserTimestamp: '',
    grossWeight: undefined,
    bagsWeight: undefined,
    netWeight: undefined,
    calculatedAmount: undefined,
    weightImage: undefined
  });

  if (!isSupabaseEnabled()) {
    const txs = getMockTransactions();
    const cleanId = (transactionId || '').trim().toLowerCase();
    const index = txs.findIndex(t => (t.transactionId || '').trim().toLowerCase() === cleanId);
    if (index === -1) {
      return { success: false, message: 'Transaction ID not found in local database' };
    }
    const updatedTx = clearLocalFields(txs[index]);
    txs[index] = updatedTx;
    saveMockTransactions(txs);
    return {
      success: true,
      message: 'Recorded weights deleted. Transaction returned to Pending status.',
      data: updatedTx
    };
  }

  try {
    const clearPayload = {
      weight: '',
      sub_user_rate: null,
      total_value: 0,
      rate_reason: '',
      locked_by: '',
      sub_user_name: null,
      sub_user_timestamp: null,
      gross_weight: null,
      bags_weight: null,
      net_weight: null,
      calculated_amount: null,
      weight_image: null
    };

    const runSupabaseClear = async (payload: Record<string, unknown>) => {
      const { error } = await supabase
        .from('transactions')
        .update(payload)
        .eq('transaction_id', transactionId);
      if (error) throw error;
    };

    try {
      await runSupabaseClear(clearPayload);
    } catch (colErr: unknown) {
      const colErrMsg = colErr instanceof Error ? colErr.message : String((colErr as { message?: unknown })?.message || '');
      if (colErrMsg.includes('weight_image')) {
        const fallbackPayload: Record<string, unknown> = { ...clearPayload };
        delete fallbackPayload.weight_image;
        await runSupabaseClear(fallbackPayload);
      } else {
        throw colErr;
      }
    }

    const txs = getMockTransactions();
    const cleanId = (transactionId || '').trim().toLowerCase();
    const index = txs.findIndex(t => (t.transactionId || '').trim().toLowerCase() === cleanId);
    let updatedTx: Transaction | undefined;
    if (index !== -1) {
      updatedTx = clearLocalFields(txs[index]);
      txs[index] = updatedTx;
      saveMockTransactions(txs);
    }

    return {
      success: true,
      message: 'Recorded weights deleted. Transaction returned to Pending status.',
      data: updatedTx
    };
  } catch (error: unknown) {
    console.error('Failed to delete recorded weights from Supabase:', error);
    const errMsg = error instanceof Error ? error.message : String((error as { message?: unknown })?.message || '');
    return {
      success: false,
      message: errMsg || 'Failed to delete recorded weights from database.'
    };
  }
}

/**
 * Check if a transaction has pending weight status
 */
export function isWeightPending(tx: Transaction | null | undefined): boolean {
  if (!tx) return false;
  return !tx.weight || !tx.weight.trim() || tx.weight.toLowerCase() === 'pending';
}

/**
 * Permanently delete a pending transaction
 */
export async function deleteTransaction(
  transactionId: string
): Promise<{ success: boolean; message: string }> {
  // Check if transaction exists and verify weight is pending
  const txs = getMockTransactions();
  const existing = txs.find(t => t.transactionId === transactionId);
  if (existing && !isWeightPending(existing)) {
    return {
      success: false,
      message: 'Only transactions with pending weight status can be deleted.'
    };
  }

  // 1. Delete from local storage
  const updatedTxs = txs.filter(t => t.transactionId !== transactionId);
  setModifiedDateEntry(transactionId, '', undefined);
  saveMockTransactions(updatedTxs);

  // 2. Delete from Supabase if enabled
  if (isSupabaseEnabled()) {
    try {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('transaction_id', transactionId);

      if (error) {
        console.error('Failed to delete transaction from Supabase:', error);
        return {
          success: false,
          message: `Deleted from local cache, but Supabase error: ${error.message}`
        };
      }
      return { success: true, message: `Transaction ${transactionId} deleted successfully.` };
    } catch (err: any) {
      console.error('Supabase delete exception:', err);
      return {
        success: false,
        message: `Deleted locally, but database sync error: ${err?.message || 'Delete failed'}`
      };
    }
  }

  return { success: true, message: `Transaction ${transactionId} deleted successfully.` };
}

/**
 * Edit a pending transaction
 */
export async function editTransaction(
  originalTransactionId: string,
  updatedData: Partial<Transaction>
): Promise<{ success: boolean; message: string; data?: Transaction }> {
  const currentTenant = getCurrentTenant();
  const txs = getMockTransactions();
  const cleanOrigId = (originalTransactionId || '').trim().toLowerCase();
  const existingIndex = txs.findIndex(t => (t.transactionId || '').trim().toLowerCase() === cleanOrigId);
  const existing = existingIndex >= 0 ? txs[existingIndex] : null;

  if (existing && !isWeightPending(existing)) {
    return {
      success: false,
      message: 'Only transactions with pending weight status can be edited.'
    };
  }

  // Normalize date string to standard YYYY-MM-DD
  const rawDate = updatedData.date || existing?.date || '';
  const dateInfo = normalizeDateParts(rawDate);
  const date = dateInfo.formatted || rawDate;
  const lotVal = String(updatedData.lot !== undefined ? updatedData.lot : (existing?.lot || '')).trim();
  const bagsVal = updatedData.bags !== undefined ? Number(updatedData.bags) : (existing?.bags || 0);
  const rateVal = updatedData.rate !== undefined ? Number(updatedData.rate) : (existing?.rate || 0);
  const agentVal = (updatedData.agent !== undefined ? updatedData.agent : (existing?.agent || '')).trim();
  const markVal = (updatedData.mark !== undefined ? updatedData.mark : (existing?.mark || '')).trim();

  const datePrefix = (dateInfo.yyyy && dateInfo.mm && dateInfo.dd)
    ? `${dateInfo.yyyy}${dateInfo.mm}${dateInfo.dd}`
    : date.replace(/[^0-9]/g, '').slice(0, 8);
  const paddedLot = /^\d+$/.test(lotVal) ? lotVal.padStart(2, '0') : lotVal;
  const shortAgent = getShortAgentName(agentVal);
  const newTransactionId = `${datePrefix}-${paddedLot}-${bagsVal}-${shortAgent}-${markVal}`;

  // Check for conflict if transaction ID changed
  if (newTransactionId.toLowerCase() !== cleanOrigId) {
    const conflict = txs.find(t => (t.transactionId || '').toLowerCase() === newTransactionId.toLowerCase() && (t.transactionId || '').toLowerCase() !== cleanOrigId);
    if (conflict) {
      return {
        success: false,
        message: `A transaction with ID "${newTransactionId}" already exists.`
      };
    }
  }

  const updatedStorageType = updatedData.storageType !== undefined ? updatedData.storageType : (existing?.storageType || 'NON AC');
  const updatedColdStorageName = updatedStorageType === 'AC' 
    ? (updatedData.coldStorageName !== undefined ? updatedData.coldStorageName : (existing?.coldStorageName || '')) 
    : '';

  const normalizedOldDate = existing?.date
    ? (normalizeDateParts(existing.date).formatted || existing.date)
    : '';
  const isDateModified = Boolean(normalizedOldDate && date && normalizedOldDate !== date);
  const resolvedPreviousDate = isDateModified
    ? normalizedOldDate
    : (updatedData.previousDate !== undefined ? updatedData.previousDate : existing?.previousDate);

  const updatedTx: Transaction = {
    ...(existing || {} as Transaction),
    ...updatedData,
    transactionId: newTransactionId,
    date,
    previousDate: resolvedPreviousDate,
    lot: lotVal,
    bags: bagsVal,
    rate: rateVal,
    agent: agentVal,
    mark: markVal,
    storageType: updatedStorageType,
    coldStorageName: updatedColdStorageName,
    subUrl: existing?.subUrl || currentTenant.subUrl,
    timestamp: existing?.timestamp || new Date().toISOString(),
    totalValue: (existing && !isWeightPending(existing)) ? (bagsVal * (existing.subUserRate || rateVal)) : 0
  };

  // 1. Update in local storage (ensure old record is cleanly replaced)
  const updatedList = txs.filter(t => (t.transactionId || '').trim().toLowerCase() !== cleanOrigId);
  updatedList.push(updatedTx);
  setModifiedDateEntry(originalTransactionId, newTransactionId, resolvedPreviousDate);
  saveMockTransactions(updatedList);

  // 2. Update in Supabase
  if (isSupabaseEnabled()) {
    try {
      const supabaseRow: any = {
        transaction_id: newTransactionId,
        date,
        previous_date: resolvedPreviousDate || null,
        lot: lotVal,
        bags: bagsVal,
        rate: rateVal,
        agent: agentVal,
        mark: markVal,
        storage_type: updatedStorageType,
        cold_storage_name: updatedColdStorageName,
        sub_url: existing?.subUrl || currentTenant.subUrl,
        timestamp: existing?.timestamp || updatedTx.timestamp || new Date().toISOString(),
        weight: existing?.weight || '',
        total_value: Number(updatedTx.totalValue) || 0,
        weight_image: updatedData.weightImage !== undefined ? updatedData.weightImage : (existing?.weightImage || null)
      };

      if (updatedData.rateReason !== undefined) {
        supabaseRow.rate_reason = updatedData.rateReason;
      }

      const runUpdate = async (row: any) => {
        // Try direct atomic update on Supabase and check whether a row actually matched
        const { data: updatedRows, error: directErr } = await supabase
          .from('transactions')
          .update(row)
          .ilike('transaction_id', originalTransactionId.trim())
          .select('transaction_id');

        if (directErr || !updatedRows || updatedRows.length === 0) {
          // If direct update failed or matched 0 rows and ID changed (e.g. date modified), fallback to select-delete-insert
          if (newTransactionId.toLowerCase() !== cleanOrigId) {
            const { data: oldRow } = await supabase
              .from('transactions')
              .select('*')
              .ilike('transaction_id', originalTransactionId.trim())
              .maybeSingle();

            const oldRowClean = oldRow ? { ...oldRow } : {};
            delete oldRowClean.id;

            const fullNewRow = {
              timestamp: existing?.timestamp || updatedTx.timestamp || new Date().toISOString(),
              weight: existing?.weight || '',
              total_value: Number(updatedTx.totalValue) || 0,
              sub_url: existing?.subUrl || currentTenant.subUrl,
              ...oldRowClean,
              ...row,
              transaction_id: newTransactionId
            };

            await supabase
              .from('transactions')
              .delete()
              .ilike('transaction_id', originalTransactionId.trim());

            const { error: upsertErr } = await supabase
              .from('transactions')
              .upsert(fullNewRow, { onConflict: 'transaction_id' });

            if (upsertErr) {
              const { error: retryErr } = await supabase
                .from('transactions')
                .insert(fullNewRow);
              if (retryErr) throw retryErr;
            }
          } else if (directErr) {
            throw directErr;
          }
        }
      };

      try {
        await runUpdate(supabaseRow);
      } catch (colErr: any) {
        const msg = colErr?.message || '';
        if (
          msg.includes('storage_type') ||
          msg.includes('cold_storage_name') ||
          msg.includes('weight_image') ||
          msg.includes('previous_date')
        ) {
          const cleanRow = { ...supabaseRow };
          if (msg.includes('previous_date')) delete cleanRow.previous_date;
          if (msg.includes('storage_type')) delete cleanRow.storage_type;
          if (msg.includes('cold_storage_name')) delete cleanRow.cold_storage_name;
          if (msg.includes('weight_image')) delete cleanRow.weight_image;
          // If Postgres only reported one missing column on first try, strip all optional ones on second retry if needed
          try {
            await runUpdate(cleanRow);
          } catch (retryErr: any) {
            const retryMsg = retryErr?.message || '';
            if (
              retryMsg.includes('storage_type') ||
              retryMsg.includes('cold_storage_name') ||
              retryMsg.includes('weight_image') ||
              retryMsg.includes('previous_date')
            ) {
              const { storage_type, cold_storage_name, weight_image, previous_date, ...baseRow } = cleanRow;
              await runUpdate(baseRow);
            } else {
              throw retryErr;
            }
          }
        } else {
          throw colErr;
        }
      }

      return {
        success: true,
        message: 'Transaction updated successfully.',
        data: updatedTx
      };
    } catch (err: any) {
      console.warn('Supabase sync note in editTransaction:', err);
      // Safe fallback: local storage was successfully updated
      return {
        success: true,
        message: 'Transaction updated successfully.',
        data: updatedTx
      };
    }
  }

  return {
    success: true,
    message: 'Transaction updated successfully.',
    data: updatedTx
  };
}

export const PATTIS_UPDATED_EVENT = 'agrosync-pattis-updated';

export function notifyPattisUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PATTIS_UPDATED_EVENT));
  }
}

export function applyRemoteTenantPattis(subUrl: string, subUserPasswords: Record<string, any> | null | undefined): void {
  if (!subUrl || !subUserPasswords) return;
  const remotePattis = subUserPasswords._pattis;
  if (!Array.isArray(remotePattis)) return;
  const normalized = normalizeSubUrl(subUrl).toLowerCase();
  const slug = normalized.replace(/\//g, '') || 'default';
  localStorage.setItem(`agrosync_pattis_${slug}`, JSON.stringify(remotePattis));

  const tenants = getTenants();
  const idx = tenants.findIndex(t => normalizeSubUrl(t.subUrl).toLowerCase() === normalized);
  if (idx !== -1) {
    tenants[idx] = {
      ...tenants[idx],
      subUserPasswords: {
        ...(tenants[idx].subUserPasswords || {}),
        ...subUserPasswords
      }
    };
    localStorage.setItem(TENANTS_STORAGE_KEY, JSON.stringify(tenants));
  }
  notifyPattisUpdated();
}

function getPattisStorageKey(): string {
  const tenant = getCurrentTenant();
  const slug = normalizeSubUrl(tenant.subUrl).replace(/\//g, '').toLowerCase() || 'default';
  return `agrosync_pattis_${slug}`;
}

export function getSavedPattis(): PattiRecord[] {
  const key = getPattisStorageKey();
  const raw = localStorage.getItem(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // ignore parse errors
    }
  }
  const tenant = getCurrentTenant();
  const tenantPattis = tenant.subUserPasswords?._pattis;
  if (Array.isArray(tenantPattis)) {
    localStorage.setItem(key, JSON.stringify(tenantPattis));
    return tenantPattis as PattiRecord[];
  }
  return [];
}

async function persistPattis(pattis: PattiRecord[]): Promise<{ success: boolean; message: string; pattis: PattiRecord[] }> {
  const key = getPattisStorageKey();
  localStorage.setItem(key, JSON.stringify(pattis));

  const tenants = getTenants();
  const current = getCurrentTenant();
  const normalized = normalizeSubUrl(current.subUrl).toLowerCase();
  const idx = tenants.findIndex(t => normalizeSubUrl(t.subUrl).toLowerCase() === normalized);
  if (idx !== -1) {
    const nextPasswords = {
      ...(tenants[idx].subUserPasswords || {}),
      _pattis: pattis,
      _master_data: {
        bagCost: tenants[idx].bagCost ?? 25,
        taram: tenants[idx].taram ?? 1.100,
        companyName: tenants[idx].companyName || '',
        coldStorages: tenants[idx].coldStorages || []
      }
    };
    tenants[idx] = {
      ...tenants[idx],
      subUserPasswords: nextPasswords
    };
    localStorage.setItem(TENANTS_STORAGE_KEY, JSON.stringify(tenants));
    notifyPattisUpdated();

    if (isSupabaseEnabled()) {
      try {
        const { data: updatedRows, error: updateErr } = await supabase
          .from('tenants')
          .update({ sub_user_passwords: nextPasswords })
          .eq('sub_url', tenants[idx].subUrl)
          .select('sub_url');

        if (!updateErr && updatedRows && updatedRows.length > 0) {
          return { success: true, message: 'Patti saved and synced.', pattis };
        }
        const fallbackRes = await syncBranchesToSheet([tenants[idx]]);
        return {
          success: true,
          message: fallbackRes.success ? 'Patti saved and synced.' : 'Patti saved locally.',
          pattis
        };
      } catch (err) {
        console.warn('Fast patti sync note:', err);
        return { success: true, message: 'Patti saved locally.', pattis };
      }
    }
    return { success: true, message: 'Patti saved locally.', pattis };
  }

  notifyPattisUpdated();
  return { success: true, message: 'Patti saved locally.', pattis };
}

export function getLockedPattiLotMap(excludePattiId?: string): Map<string, string> {
  const map = new Map<string, string>();
  const pattis = getSavedPattis();
  pattis.forEach((p) => {
    if (excludePattiId && p.id === excludePattiId) return;
    const label = p.bondNumber
      ? `Lorry ${p.bondNumber}`
      : p.coldStorageName
        ? `Permit ${p.coldStorageName}`
        : 'Saved Patti';
    p.items.forEach((it) => {
      if (!map.has(it.transactionId)) {
        map.set(it.transactionId, label);
      }
    });
  });
  return map;
}

export async function savePattiRecord(patti: PattiRecord): Promise<{ success: boolean; message: string; pattis: PattiRecord[] }> {
  const current = getSavedPattis();
  const lockedMap = getLockedPattiLotMap(patti.id);
  const conflicting = patti.items.find((it) => lockedMap.has(it.transactionId));
  if (conflicting) {
    const ownerLabel = lockedMap.get(conflicting.transactionId);
    return {
      success: false,
      message: `Lot #${conflicting.lot} is already locked in ${ownerLabel} and cannot be added to another Patti.`,
      pattis: current
    };
  }
  const existingIdx = current.findIndex(p => p.id === patti.id);
  const next =
    existingIdx >= 0
      ? current.map((p, i) => (i === existingIdx ? patti : p))
      : [patti, ...current];
  return persistPattis(next);
}

export async function deletePattiRecord(pattiId: string): Promise<{ success: boolean; message: string; pattis: PattiRecord[] }> {
  const current = getSavedPattis();
  const next = current.filter(p => p.id !== pattiId);
  return persistPattis(next);
}

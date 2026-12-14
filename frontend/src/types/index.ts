export type Kind = "material" | "weft";
export interface Item {
  id?: number;
  description: string;
  nos: string | null;
  meter: string | null;
  weight: string | null;
  remarks: string;
  serial_number?: number;
}
export interface Entry {
  id: number;
  gp_number: string;
  outward_type: Kind;
  date: string;
  party_name: string;
  through: string;
  receiver_name: string;
  receiver_mobile: string;
  vehicle_number: string;
  items: Item[];
  updated_at: string;
  created_at: string;
  deleted_at: string | null;
  gate_pass_id: number | null;
}
export interface PassItem {
  outward_item_id?: number;
  description: string;
  quantity: string | null;
  return_type: "Return" | "Non-Return";
  remark: string;
}
export interface GatePass {
  settlement_status?: string;
  system_remark?: string;
  id: number;
  entry_id: number;
  created_at: string;
  snapshot: {
    gp_number: string;
    date: string;
    party_name: string;
    outward_type: Kind;
    source_updated_at: string;
    receiver_name?: string | null;
    company: { name: string; address: string; telephone: string; use_logo?: boolean };
    demo?: boolean;
  };
  items: PassItem[];
}
export interface Settings {
  company: {
    name: string;
    address: string;
    telephone: string;
    confirmed: boolean;
    use_logo: boolean;
  };
  preferences: {
    retention_months: 12 | 24;
    admin_notification_email: string;
    notification_email_2?: string | null;
    notification_email_3?: string | null;
    shared_numbering: boolean;
    next_shared: number;
    next_material: number;
    next_weft: number;
  };
  retention_review_count: number;
  demo: boolean;
}

import type { ServiceDeskAccountContext, ServiceDeskDetail } from './serviceDesk';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type JsonObject = Record<string, unknown>;

export type Database = {
  public: {
    Tables: {
      account_branches: {
        Row: {
          id: string;
          organization_id: string | null;
          account_id: string;
          name: string;
          zip: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          neighborhood: string | null;
          city: string | null;
          state: string | null;
          cnpj: string | null;
          ie: string | null;
          payment_terms: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          account_id: string;
          name: string;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          cnpj?: string | null;
          ie?: string | null;
          payment_terms?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          account_id?: string;
          name?: string;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          cnpj?: string | null;
          ie?: string | null;
          payment_terms?: string | null;
          created_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'account_branches_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
        ];
      };
      account_contacts: {
        Row: {
          id: string;
          organization_id: string | null;
          account_id: string;
          name: string;
          email: string | null;
          mobile_phone: string | null;
          landline_phone: string | null;
          role: string | null;
          linkedin: string | null;
          is_primary: boolean | null;
          department: string | null;
          notes: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          account_id: string;
          name: string;
          email?: string | null;
          mobile_phone?: string | null;
          landline_phone?: string | null;
          role?: string | null;
          linkedin?: string | null;
          is_primary?: boolean | null;
          department?: string | null;
          notes?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          account_id?: string;
          name?: string;
          email?: string | null;
          mobile_phone?: string | null;
          landline_phone?: string | null;
          role?: string | null;
          linkedin?: string | null;
          is_primary?: boolean | null;
          department?: string | null;
          notes?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'account_contacts_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
        ];
      };
      accounts: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          cnpj: string | null;
          ie: string | null;
          segment: string | null;
          status: string | null;
          zip: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          neighborhood: string | null;
          city: string | null;
          state: string | null;
          tags: string[] | null;
          relationship_type: string | null;
          logo_url: string | null;
          payment_terms: string | null;
          description: string | null;
          aggregate_revision: string;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          cnpj?: string | null;
          ie?: string | null;
          segment?: string | null;
          status?: string | null;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          tags?: string[] | null;
          relationship_type?: string | null;
          logo_url?: string | null;
          payment_terms?: string | null;
          description?: string | null;
          aggregate_revision?: string;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          cnpj?: string | null;
          ie?: string | null;
          segment?: string | null;
          status?: string | null;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          tags?: string[] | null;
          relationship_type?: string | null;
          logo_url?: string | null;
          payment_terms?: string | null;
          description?: string | null;
          aggregate_revision?: string;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      activities: {
        Row: {
          id: string;
          organization_id: string;
          title: string;
          description: string | null;
          type: string;
          status: string;
          priority: string;
          dueDate: string | null;
          dueTime: string | null;
          assignedTo: string | null;
          related_to: JsonObject | null;
          deal_id: string | null;
          account_id: string | null;
          source: string | null;
          completed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          title: string;
          description?: string | null;
          type?: string;
          status?: string;
          priority?: string;
          dueDate?: string | null;
          dueTime?: string | null;
          assignedTo?: string | null;
          related_to?: JsonObject | null;
          deal_id?: string | null;
          account_id?: string | null;
          source?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          title?: string;
          description?: string | null;
          type?: string;
          status?: string;
          priority?: string;
          dueDate?: string | null;
          dueTime?: string | null;
          assignedTo?: string | null;
          related_to?: JsonObject | null;
          deal_id?: string | null;
          account_id?: string | null;
          source?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'activities_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'activities_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_activity_suggestions: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string | null;
          deal_id: string | null;
          type: string | null;
          title: string | null;
          description: string | null;
          priority: string | null;
          suggested_due_date: string | null;
          reasoning: string | null;
          status: string | null;
          metadata: JsonObject | null;
          rule_code: string | null;
          rule_day: string | null;
          rule_owner_id: string | null;
          decision_actor_id: string | null;
          decided_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id?: string | null;
          deal_id?: string | null;
          type?: string | null;
          title?: string | null;
          description?: string | null;
          priority?: string | null;
          suggested_due_date?: string | null;
          reasoning?: string | null;
          status?: string | null;
          metadata?: JsonObject | null;
          rule_code?: string | null;
          rule_day?: string | null;
          rule_owner_id?: string | null;
          decision_actor_id?: string | null;
          decided_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string | null;
          deal_id?: string | null;
          type?: string | null;
          title?: string | null;
          description?: string | null;
          priority?: string | null;
          suggested_due_date?: string | null;
          reasoning?: string | null;
          status?: string | null;
          metadata?: JsonObject | null;
          rule_code?: string | null;
          rule_day?: string | null;
          rule_owner_id?: string | null;
          decision_actor_id?: string | null;
          decided_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_activity_suggestions_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      api_keys: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          token_prefix: string;
          status: string | null;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          token_prefix: string;
          status?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          token_prefix?: string;
          status?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Relationships: [];
      };
      app_settings: {
        Row: {
          id: string;
          organization_id: string | null;
          key: string;
          value: JsonObject | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          key: string;
          value?: JsonObject | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          key?: string;
          value?: JsonObject | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          organization_id: string | null;
          user_name: string;
          action: string;
          details: string | null;
          category: string | null;
          ip_address: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          user_name: string;
          action: string;
          details?: string | null;
          category?: string | null;
          ip_address?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          user_name?: string;
          action?: string;
          details?: string | null;
          category?: string | null;
          ip_address?: string | null;
          created_at?: string | null;
        };
        Relationships: [];
      };
      automation_logs: {
        Row: {
          id: string;
          organization_id: string;
          automation_id: string | null;
          status: string | null;
          message: string | null;
          result: JsonObject | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          automation_id?: string | null;
          status?: string | null;
          message?: string | null;
          result?: JsonObject | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          automation_id?: string | null;
          status?: string | null;
          message?: string | null;
          result?: JsonObject | null;
          created_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'automation_logs_automation_id_fkey';
            columns: ['automation_id'];
            isOneToOne: false;
            referencedRelation: 'automations';
            referencedColumns: ['id'];
          },
        ];
      };
      automations: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          category: string | null;
          type: string | null;
          trigger_type: string | null;
          trigger_config: JsonObject | null;
          conditions: JsonObject[] | null;
          action_type: string | null;
          action_config: JsonObject | null;
          actions: JsonObject[] | null;
          is_active: boolean;
          status: string | null;
          runtime_version: number;
          runtime_actor_id: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          description?: string | null;
          category?: string | null;
          type?: string | null;
          trigger_type?: string | null;
          trigger_config?: JsonObject | null;
          conditions?: JsonObject[] | null;
          action_type?: string | null;
          action_config?: JsonObject | null;
          actions?: JsonObject[] | null;
          is_active?: boolean;
          status?: string | null;
          runtime_version?: number;
          runtime_actor_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          description?: string | null;
          category?: string | null;
          type?: string | null;
          trigger_type?: string | null;
          trigger_config?: JsonObject | null;
          conditions?: JsonObject[] | null;
          action_type?: string | null;
          action_config?: JsonObject | null;
          actions?: JsonObject[] | null;
          is_active?: boolean;
          status?: string | null;
          runtime_version?: number;
          runtime_actor_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      campaigns: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          type: string | null;
          status: string | null;
          start_date: string | null;
          end_date: string | null;
          goal: number | null;
          value: number | null;
          active: boolean | null;
          commission_percent: number | null;
          commission_absolute: number | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name?: string;
          description?: string | null;
          type?: string | null;
          status?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          goal?: number | null;
          value?: number | null;
          active?: boolean | null;
          commission_percent?: number | null;
          commission_absolute?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          description?: string | null;
          type?: string | null;
          status?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          goal?: number | null;
          value?: number | null;
          active?: boolean | null;
          commission_percent?: number | null;
          commission_absolute?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      contact_blacklists: {
        Row: {
          id: string;
          organization_id: string;
          email: string | null;
          phone: string | null;
          reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          email?: string | null;
          phone?: string | null;
          reason?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          email?: string | null;
          phone?: string | null;
          reason?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      contact_suggestions: {
        Row: {
          id: string;
          organization_id: string;
          account_id: string | null;
          name: string | null;
          email: string | null;
          phone: string | null;
          role: string | null;
          company_name: string | null;
          original_source: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          account_id?: string | null;
          name?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: string | null;
          company_name?: string | null;
          original_source?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          account_id?: string | null;
          name?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: string | null;
          company_name?: string | null;
          original_source?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contact_suggestions_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
        ];
      };
      contracts: {
        Row: {
          id: string;
          organization_id: string;
          title: string;
          company_name: string;
          value: number | null;
          status: string;
          type: string;
          signer_name: string | null;
          signer_role: string | null;
          deal_id: string | null;
          proposal_id: string | null;
          content_json: JsonObject | null;
          signature_image: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          title: string;
          company_name: string;
          value?: number | null;
          status?: string;
          type?: string;
          signer_name?: string | null;
          signer_role?: string | null;
          deal_id?: string | null;
          proposal_id?: string | null;
          content_json?: JsonObject | null;
          signature_image?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          title?: string;
          company_name?: string;
          value?: number | null;
          status?: string;
          type?: string;
          signer_name?: string | null;
          signer_role?: string | null;
          deal_id?: string | null;
          proposal_id?: string | null;
          content_json?: JsonObject | null;
          signature_image?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contracts_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contracts_proposal_id_fkey';
            columns: ['proposal_id'];
            isOneToOne: false;
            referencedRelation: 'proposals';
            referencedColumns: ['id'];
          },
        ];
      };
      crm_price_list_batches: {
        Row: {
          id: string;
          organization_id: string;
          actor_id: string;
          request_id: string;
          name: string;
          manufacturer: string;
          file_name: string;
          currency: 'BRL' | 'USD' | null;
          uploaded_at: string;
          total_products: number;
          created_products: number;
        };
        Insert: {
          id?: string;
          organization_id: string;
          actor_id: string;
          request_id: string;
          name: string;
          manufacturer: string;
          file_name: string;
          currency?: 'BRL' | 'USD' | null;
          uploaded_at?: string;
          total_products: number;
          created_products: number;
        };
        Update: {
          id?: string;
          organization_id?: string;
          actor_id?: string;
          request_id?: string;
          name?: string;
          manufacturer?: string;
          file_name?: string;
          currency?: 'BRL' | 'USD' | null;
          uploaded_at?: string;
          total_products?: number;
          created_products?: number;
        };
        Relationships: [];
      };
      crm_price_list_items: {
        Row: {
          organization_id: string;
          batch_id: string;
          line_no: number;
          sku: string;
          name: string;
          category: string;
          amount: number | null;
          product_id: string;
          disposition: string;
        };
        Insert: {
          organization_id: string;
          batch_id: string;
          line_no: number;
          sku: string;
          name: string;
          category: string;
          amount?: number | null;
          product_id: string;
          disposition: string;
        };
        Update: {
          organization_id?: string;
          batch_id?: string;
          line_no?: number;
          sku?: string;
          name?: string;
          category?: string;
          amount?: number | null;
          product_id?: string;
          disposition?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'crm_price_list_items_batch_id_fkey';
            columns: ['batch_id'];
            isOneToOne: false;
            referencedRelation: 'crm_price_list_batches';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_price_list_items_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      customer_assets: {
        Row: {
          id: string;
          organization_id: string;
          account_id: string;
          service_contract_id: string | null;
          type: string | null;
          manufacturer: string;
          name_model: string;
          serial_number_or_key: string | null;
          purchase_date: string | null;
          warranty_expires_at: string | null;
          status: string | null;
          created_by: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          account_id: string;
          service_contract_id?: string | null;
          type?: string | null;
          manufacturer: string;
          name_model: string;
          serial_number_or_key?: string | null;
          purchase_date?: string | null;
          warranty_expires_at?: string | null;
          status?: string | null;
          created_by?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          account_id?: string;
          service_contract_id?: string | null;
          type?: string | null;
          manufacturer?: string;
          name_model?: string;
          serial_number_or_key?: string | null;
          purchase_date?: string | null;
          warranty_expires_at?: string | null;
          status?: string | null;
          created_by?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'customer_assets_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'customer_assets_service_contract_id_fkey';
            columns: ['service_contract_id'];
            isOneToOne: false;
            referencedRelation: 'service_contracts';
            referencedColumns: ['id'];
          },
        ];
      };
      deal_activities: {
        Row: {
          id: string;
          organization_id: string | null;
          deal_id: string;
          type: string;
          description: string | null;
          user_name: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          deal_id: string;
          type: string;
          description?: string | null;
          user_name?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          deal_id?: string;
          type?: string;
          description?: string | null;
          user_name?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'deal_activities_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      deal_products: {
        Row: {
          id: string;
          organization_id: string | null;
          deal_id: string;
          product_id: string | null;
          parent_id: string | null;
          name: string;
          display_name: string | null;
          sku: string | null;
          description: string | null;
          unit_price: number | null;
          quantity: number | null;
          cost: number | null;
          margin: number | null;
          category: string | null;
          subcategory: string | null;
          brand: string | null;
          manufacturer: string | null;
          custom_label: string | null;
          display_order: number | null;
          billing_type: string | null;
          pricing_model: string | null;
          duration: number | null;
          duration_unit: string | null;
          duration_months: number | null;
          is_bid: boolean | null;
          bid_number: string | null;
          bid_validity: string | null;
          is_usd: boolean | null;
          usd_cost: number | null;
          exchange_rate: number | null;
          present_in_usd: boolean | null;
          is_optional: boolean | null;
          show_sku_on_proposal: boolean | null;
          distributor_id: string | null;
          distributor_branch_id: string | null;
          distributor_cnpj: string | null;
          external_id: string | null;
          expiration_date: string | null;
          ncm: string | null;
          icms: number | null;
          ipi: number | null;
          tech_details: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          deal_id: string;
          product_id?: string | null;
          parent_id?: string | null;
          name: string;
          display_name?: string | null;
          sku?: string | null;
          description?: string | null;
          unit_price?: number | null;
          quantity?: number | null;
          cost?: number | null;
          margin?: number | null;
          category?: string | null;
          subcategory?: string | null;
          brand?: string | null;
          manufacturer?: string | null;
          custom_label?: string | null;
          display_order?: number | null;
          billing_type?: string | null;
          pricing_model?: string | null;
          duration?: number | null;
          duration_unit?: string | null;
          duration_months?: number | null;
          is_bid?: boolean | null;
          bid_number?: string | null;
          bid_validity?: string | null;
          is_usd?: boolean | null;
          usd_cost?: number | null;
          exchange_rate?: number | null;
          present_in_usd?: boolean | null;
          is_optional?: boolean | null;
          show_sku_on_proposal?: boolean | null;
          distributor_id?: string | null;
          distributor_branch_id?: string | null;
          distributor_cnpj?: string | null;
          external_id?: string | null;
          expiration_date?: string | null;
          ncm?: string | null;
          icms?: number | null;
          ipi?: number | null;
          tech_details?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          deal_id?: string;
          product_id?: string | null;
          parent_id?: string | null;
          name?: string;
          display_name?: string | null;
          sku?: string | null;
          description?: string | null;
          unit_price?: number | null;
          quantity?: number | null;
          cost?: number | null;
          margin?: number | null;
          category?: string | null;
          subcategory?: string | null;
          brand?: string | null;
          manufacturer?: string | null;
          custom_label?: string | null;
          display_order?: number | null;
          billing_type?: string | null;
          pricing_model?: string | null;
          duration?: number | null;
          duration_unit?: string | null;
          duration_months?: number | null;
          is_bid?: boolean | null;
          bid_number?: string | null;
          bid_validity?: string | null;
          is_usd?: boolean | null;
          usd_cost?: number | null;
          exchange_rate?: number | null;
          present_in_usd?: boolean | null;
          is_optional?: boolean | null;
          show_sku_on_proposal?: boolean | null;
          distributor_id?: string | null;
          distributor_branch_id?: string | null;
          distributor_cnpj?: string | null;
          external_id?: string | null;
          expiration_date?: string | null;
          ncm?: string | null;
          icms?: number | null;
          ipi?: number | null;
          tech_details?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'deal_products_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deal_products_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deal_products_parent_id_fkey';
            columns: ['parent_id'];
            isOneToOne: false;
            referencedRelation: 'deal_products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deal_products_distributor_id_fkey';
            columns: ['distributor_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deal_products_distributor_branch_id_fkey';
            columns: ['distributor_branch_id'];
            isOneToOne: false;
            referencedRelation: 'account_branches';
            referencedColumns: ['id'];
          },
        ];
      };
      deal_quotes: {
        Row: {
          id: string;
          organization_id: string;
          deal_id: string | null;
          content: JsonObject | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          deal_id?: string | null;
          content?: JsonObject | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          deal_id?: string | null;
          content?: JsonObject | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'deal_quotes_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      deal_rooms: {
        Row: {
          id: string;
          organization_id: string | null;
          deal_id: string;
          access_token: string | null;
          is_active: boolean | null;
          theme_color: string | null;
          company_logo_url: string | null;
          last_accessed_at: string | null;
          created_at: string | null;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          deal_id: string;
          access_token?: string | null;
          is_active?: boolean | null;
          theme_color?: string | null;
          company_logo_url?: string | null;
          last_accessed_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          deal_id?: string;
          access_token?: string | null;
          is_active?: boolean | null;
          theme_color?: string | null;
          company_logo_url?: string | null;
          last_accessed_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'deal_rooms_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      deals: {
        Row: {
          id: string;
          organization_id: string;
          account_id: string | null;
          owner_id: string | null;
          title: string;
          company: string | null;
          value: number | null;
          probability: number | null;
          stage: string;
          owner: string | null;
          tags: string[] | null;
          description: string | null;
          days_in_stage: number | null;
          expected_close_date: string | null;
          won_at: string | null;
          lost_at: string | null;
          loss_reason: string | null;
          health_score: number | null;
          health_trend: string | null;
          risk_factors: string[] | null;
          last_analysis_at: string | null;
          last_contact_date: string | null;
          billing_type: string | null;
          distributor_id: string | null;
          distributor_contact_id: string | null;
          client_contact_id: string | null;
          manufacturer_contact_id: string | null;
          supplier_id: string | null;
          custom_fields: JsonObject | null;
          lead_source: string | null;
          next_step: string | null;
          commission_deduction: number | null;
          commission_status: string | null;
          commission_paid_value: number | null;
          is_new_client: boolean | null;
          client_contact_role: string | null;
          client_contact_notes: string | null;
          client_contact_last_interaction: string | null;
          distributor_contact_role: string | null;
          distributor_contact_notes: string | null;
          distributor_contact_last_interaction: string | null;
          manufacturer_contact_role: string | null;
          manufacturer_contact_notes: string | null;
          manufacturer_contact_last_interaction: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          account_id?: string | null;
          owner_id?: string | null;
          title: string;
          company?: string | null;
          value?: number | null;
          probability?: number | null;
          stage?: string;
          owner?: string | null;
          tags?: string[] | null;
          description?: string | null;
          days_in_stage?: number | null;
          expected_close_date?: string | null;
          won_at?: string | null;
          lost_at?: string | null;
          loss_reason?: string | null;
          health_score?: number | null;
          health_trend?: string | null;
          risk_factors?: string[] | null;
          last_analysis_at?: string | null;
          last_contact_date?: string | null;
          billing_type?: string | null;
          distributor_id?: string | null;
          distributor_contact_id?: string | null;
          client_contact_id?: string | null;
          manufacturer_contact_id?: string | null;
          supplier_id?: string | null;
          custom_fields?: JsonObject | null;
          lead_source?: string | null;
          next_step?: string | null;
          commission_deduction?: number | null;
          commission_status?: string | null;
          commission_paid_value?: number | null;
          is_new_client?: boolean | null;
          client_contact_role?: string | null;
          client_contact_notes?: string | null;
          client_contact_last_interaction?: string | null;
          distributor_contact_role?: string | null;
          distributor_contact_notes?: string | null;
          distributor_contact_last_interaction?: string | null;
          manufacturer_contact_role?: string | null;
          manufacturer_contact_notes?: string | null;
          manufacturer_contact_last_interaction?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          account_id?: string | null;
          owner_id?: string | null;
          title?: string;
          company?: string | null;
          value?: number | null;
          probability?: number | null;
          stage?: string;
          owner?: string | null;
          tags?: string[] | null;
          description?: string | null;
          days_in_stage?: number | null;
          expected_close_date?: string | null;
          won_at?: string | null;
          lost_at?: string | null;
          loss_reason?: string | null;
          health_score?: number | null;
          health_trend?: string | null;
          risk_factors?: string[] | null;
          last_analysis_at?: string | null;
          last_contact_date?: string | null;
          billing_type?: string | null;
          distributor_id?: string | null;
          distributor_contact_id?: string | null;
          client_contact_id?: string | null;
          manufacturer_contact_id?: string | null;
          supplier_id?: string | null;
          custom_fields?: JsonObject | null;
          lead_source?: string | null;
          next_step?: string | null;
          commission_deduction?: number | null;
          commission_status?: string | null;
          commission_paid_value?: number | null;
          is_new_client?: boolean | null;
          client_contact_role?: string | null;
          client_contact_notes?: string | null;
          client_contact_last_interaction?: string | null;
          distributor_contact_role?: string | null;
          distributor_contact_notes?: string | null;
          distributor_contact_last_interaction?: string | null;
          manufacturer_contact_role?: string | null;
          manufacturer_contact_notes?: string | null;
          manufacturer_contact_last_interaction?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'deals_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_distributor_id_fkey';
            columns: ['distributor_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_distributor_contact_id_fkey';
            columns: ['distributor_contact_id'];
            isOneToOne: false;
            referencedRelation: 'account_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_client_contact_id_fkey';
            columns: ['client_contact_id'];
            isOneToOne: false;
            referencedRelation: 'account_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_manufacturer_contact_id_fkey';
            columns: ['manufacturer_contact_id'];
            isOneToOne: false;
            referencedRelation: 'account_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'deals_supplier_id_fkey';
            columns: ['supplier_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
        ];
      };
      document_storage_intents: {
        Row: {
          id: string;
          organization_id: string;
          actor_id: string;
          entity_type: string;
          entity_id: string;
          file_path: string;
          state: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          actor_id: string;
          entity_type: string;
          entity_id: string;
          file_path: string;
          state?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          actor_id?: string;
          entity_type?: string;
          entity_id?: string;
          file_path?: string;
          state?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      documents: {
        Row: {
          id: string;
          organization_id: string;
          entity_type: string | null;
          entity_id: string | null;
          category: string | null;
          name: string | null;
          file_name: string | null;
          file_path: string | null;
          file_type: string | null;
          file_size: number | null;
          description: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          entity_type?: string | null;
          entity_id?: string | null;
          category?: string | null;
          name?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_type?: string | null;
          file_size?: number | null;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          entity_type?: string | null;
          entity_id?: string | null;
          category?: string | null;
          name?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_type?: string | null;
          file_size?: number | null;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      email_templates: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          subject: string | null;
          body: string | null;
          content: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          subject?: string | null;
          body?: string | null;
          content?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          subject?: string | null;
          body?: string | null;
          content?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      gamification_badges: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          icon: string | null;
          criteria: string | null;
          points: number | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          icon?: string | null;
          criteria?: string | null;
          points?: number | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          icon?: string | null;
          criteria?: string | null;
          points?: number | null;
          created_at?: string | null;
        };
        Relationships: [];
      };
      integrations: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          provider: string;
          status: string | null;
          config_json: JsonObject | null;
          last_sync: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          provider: string;
          status?: string | null;
          config_json?: JsonObject | null;
          last_sync?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          provider?: string;
          status?: string | null;
          config_json?: JsonObject | null;
          last_sync?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      invitations: {
        Row: {
          id: string;
          organization_id: string;
          email: string;
          role: string;
          invited_by: string;
          status: string;
          expires_at: string;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          email: string;
          role: string;
          invited_by: string;
          status?: string;
          expires_at: string;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          email?: string;
          role?: string;
          invited_by?: string;
          status?: string;
          expires_at?: string;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'invitations_invited_by_fkey';
            columns: ['invited_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      leads: {
        Row: {
          id: string;
          organization_id: string;
          name: string | null;
          contact_name: string | null;
          email: string | null;
          phone: string | null;
          mobile_phone: string | null;
          company: string | null;
          company_name: string | null;
          position: string | null;
          status: string | null;
          source: string | null;
          origin: string | null;
          segment: string | null;
          interest: string | null;
          notes: string | null;
          description: string | null;
          value: number | null;
          cnpj: string | null;
          ie: string | null;
          zip: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          neighborhood: string | null;
          city: string | null;
          state: string | null;
          owner: string | null;
          assigned_to: string | null;
          converted_account_id: string | null;
          converted_deal_id: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name?: string | null;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          mobile_phone?: string | null;
          company?: string | null;
          company_name?: string | null;
          position?: string | null;
          status?: string | null;
          source?: string | null;
          origin?: string | null;
          segment?: string | null;
          interest?: string | null;
          notes?: string | null;
          description?: string | null;
          value?: number | null;
          cnpj?: string | null;
          ie?: string | null;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          owner?: string | null;
          assigned_to?: string | null;
          converted_account_id?: string | null;
          converted_deal_id?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string | null;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          mobile_phone?: string | null;
          company?: string | null;
          company_name?: string | null;
          position?: string | null;
          status?: string | null;
          source?: string | null;
          origin?: string | null;
          segment?: string | null;
          interest?: string | null;
          notes?: string | null;
          description?: string | null;
          value?: number | null;
          cnpj?: string | null;
          ie?: string | null;
          zip?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          neighborhood?: string | null;
          city?: string | null;
          state?: string | null;
          owner?: string | null;
          assigned_to?: string | null;
          converted_account_id?: string | null;
          converted_deal_id?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_assigned_to_fkey';
            columns: ['assigned_to'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_converted_account_id_fkey';
            columns: ['converted_account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_converted_deal_id_fkey';
            columns: ['converted_deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      omnichannel_conversations: {
        Row: {
          id: string;
          organization_id: string;
          channel: string;
          external_id: string | null;
          contact_id: string | null;
          deal_id: string | null;
          status: string;
          assigned_to: string | null;
          last_message_at: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          channel: string;
          external_id?: string | null;
          contact_id?: string | null;
          deal_id?: string | null;
          status?: string;
          assigned_to?: string | null;
          last_message_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          channel?: string;
          external_id?: string | null;
          contact_id?: string | null;
          deal_id?: string | null;
          status?: string;
          assigned_to?: string | null;
          last_message_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      omnichannel_messages: {
        Row: {
          id: string;
          organization_id: string;
          conversation_id: string;
          direction: string;
          sender_id: string | null;
          body: string;
          metadata: JsonObject | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          conversation_id: string;
          direction: string;
          sender_id?: string | null;
          body: string;
          metadata?: JsonObject | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          conversation_id?: string;
          direction?: string;
          sender_id?: string | null;
          body?: string;
          metadata?: JsonObject | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'omnichannel_messages_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'omnichannel_conversations';
            referencedColumns: ['id'];
          },
        ];
      };
      organization_settings: {
        Row: {
          id: string;
          organization_id: string;
          settings: JsonObject | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          settings?: JsonObject | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          settings?: JsonObject | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      pipeline_stages: {
        Row: {
          id: string;
          organization_id: string | null;
          name: string;
          color: string | null;
          order_index: number | null;
          probability: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          name: string;
          color?: string | null;
          order_index?: number | null;
          probability?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          name?: string;
          color?: string | null;
          order_index?: number | null;
          probability?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          category: string | null;
          subcategory: string | null;
          brand: string | null;
          icon: string | null;
          description: string | null;
          sku: string | null;
          price: number | null;
          cost: number | null;
          show_sku_on_proposal: boolean | null;
          duration: number | null;
          duration_unit: string | null;
          duration_months: number | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name?: string;
          category?: string | null;
          subcategory?: string | null;
          brand?: string | null;
          icon?: string | null;
          description?: string | null;
          sku?: string | null;
          price?: number | null;
          cost?: number | null;
          show_sku_on_proposal?: boolean | null;
          duration?: number | null;
          duration_unit?: string | null;
          duration_months?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          category?: string | null;
          subcategory?: string | null;
          brand?: string | null;
          icon?: string | null;
          description?: string | null;
          sku?: string | null;
          price?: number | null;
          cost?: number | null;
          show_sku_on_proposal?: boolean | null;
          duration?: number | null;
          duration_unit?: string | null;
          duration_months?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          organization_id: string | null;
          full_name: string | null;
          avatar_url: string | null;
          email: string | null;
          phone: string | null;
          role: string;
          roles: string[] | null;
          status: string | null;
          theme_preference: string | null;
          monthly_goal: number | null;
          yearly_goal: number | null;
          quarterly_goals: JsonObject | null;
          commission_rules: JsonObject | null;
          commission_rate: number | null;
          raw_user_meta_data: JsonObject | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id: string;
          organization_id?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: string | null;
          roles?: string[] | null;
          status?: string | null;
          theme_preference?: string | null;
          monthly_goal?: number | null;
          yearly_goal?: number | null;
          quarterly_goals?: JsonObject | null;
          commission_rules?: JsonObject | null;
          commission_rate?: number | null;
          raw_user_meta_data?: JsonObject | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          email?: string | null;
          phone?: string | null;
          role?: string | null;
          roles?: string[] | null;
          status?: string | null;
          theme_preference?: string | null;
          monthly_goal?: number | null;
          yearly_goal?: number | null;
          quarterly_goals?: JsonObject | null;
          commission_rules?: JsonObject | null;
          commission_rate?: number | null;
          raw_user_meta_data?: JsonObject | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      project_handovers: {
        Row: {
          id: string;
          organization_id: string;
          deal_id: string;
          technical_lead_id: string | null;
          status: string;
          checklist_data: JsonObject;
          acceptance_term_url: string | null;
          completed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          deal_id?: string;
          technical_lead_id?: string | null;
          status?: string;
          checklist_data?: JsonObject;
          acceptance_term_url?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          deal_id?: string;
          technical_lead_id?: string | null;
          status?: string;
          checklist_data?: JsonObject;
          acceptance_term_url?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'project_handovers_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'project_handovers_technical_lead_id_fkey';
            columns: ['technical_lead_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      proposal_signatures: {
        Row: {
          id: string;
          organization_id: string | null;
          proposal_id: string | null;
          signature_data: string | null;
          signature_type: string | null;
          signer_name: string | null;
          signer_email: string | null;
          signer_company: string | null;
          signer_title: string | null;
          signer_role: string | null;
          signature_image: string | null;
          signer_ip: string | null;
          user_agent: string | null;
          certificate_hash: string | null;
          signed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          proposal_id?: string | null;
          signature_data?: string | null;
          signature_type?: string | null;
          signer_name?: string | null;
          signer_email?: string | null;
          signer_company?: string | null;
          signer_title?: string | null;
          signer_role?: string | null;
          signature_image?: string | null;
          signer_ip?: string | null;
          user_agent?: string | null;
          certificate_hash?: string | null;
          signed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          proposal_id?: string | null;
          signature_data?: string | null;
          signature_type?: string | null;
          signer_name?: string | null;
          signer_email?: string | null;
          signer_company?: string | null;
          signer_title?: string | null;
          signer_role?: string | null;
          signature_image?: string | null;
          signer_ip?: string | null;
          user_agent?: string | null;
          certificate_hash?: string | null;
          signed_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'proposal_signatures_proposal_id_fkey';
            columns: ['proposal_id'];
            isOneToOne: false;
            referencedRelation: 'proposals';
            referencedColumns: ['id'];
          },
        ];
      };
      proposal_versions: {
        Row: {
          id: string;
          organization_id: string;
          proposal_id: string;
          version: number;
          content: JsonObject | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          proposal_id: string;
          version: number;
          content?: JsonObject | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          proposal_id?: string;
          version?: number;
          content?: JsonObject | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'proposal_versions_proposal_id_fkey';
            columns: ['proposal_id'];
            isOneToOne: false;
            referencedRelation: 'proposals';
            referencedColumns: ['id'];
          },
        ];
      };
      proposals: {
        Row: {
          id: string;
          organization_id: string;
          deal_id: string | null;
          number: string | null;
          title: string;
          company_name: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_email: string | null;
          status: string | null;
          template: string | null;
          template_id: string | null;
          version: number;
          subtotal: number | null;
          discount: number | null;
          total: number | null;
          valid_until: string | null;
          content: JsonObject | null;
          content_json: JsonObject | null;
          products: JsonObject[] | null;
          products_json: JsonObject[] | null;
          terms: string | null;
          public_token: string | null;
          allow_signature: boolean | null;
          signature_required: boolean | null;
          sent_at: string | null;
          viewed_at: string | null;
          signed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          deal_id?: string | null;
          number?: string | null;
          title: string;
          company_name?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_email?: string | null;
          status?: string | null;
          template?: string | null;
          template_id?: string | null;
          version?: number;
          subtotal?: number | null;
          discount?: number | null;
          total?: number | null;
          valid_until?: string | null;
          content?: JsonObject | null;
          content_json?: JsonObject | null;
          products?: JsonObject[] | null;
          products_json?: JsonObject[] | null;
          terms?: string | null;
          public_token?: string | null;
          allow_signature?: boolean | null;
          signature_required?: boolean | null;
          sent_at?: string | null;
          viewed_at?: string | null;
          signed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          deal_id?: string | null;
          number?: string | null;
          title?: string;
          company_name?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_email?: string | null;
          status?: string | null;
          template?: string | null;
          template_id?: string | null;
          version?: number;
          subtotal?: number | null;
          discount?: number | null;
          total?: number | null;
          valid_until?: string | null;
          content?: JsonObject | null;
          content_json?: JsonObject | null;
          products?: JsonObject[] | null;
          products_json?: JsonObject[] | null;
          terms?: string | null;
          public_token?: string | null;
          allow_signature?: boolean | null;
          signature_required?: boolean | null;
          sent_at?: string | null;
          viewed_at?: string | null;
          signed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'proposals_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      purchase_orders: {
        Row: {
          id: string;
          organization_id: string;
          deal_id: string | null;
          distributor_id: string | null;
          status: string | null;
          total_value: number | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          deal_id?: string | null;
          distributor_id?: string | null;
          status?: string | null;
          total_value?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          deal_id?: string | null;
          distributor_id?: string | null;
          status?: string | null;
          total_value?: number | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      sales_order_installments: {
        Row: {
          id: string;
          organization_id: string;
          sales_order_id: string;
          amount: number;
          due_date: string;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          sales_order_id: string;
          amount?: number;
          due_date: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          sales_order_id?: string;
          amount?: number;
          due_date?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_order_installments_sales_order_id_fkey';
            columns: ['sales_order_id'];
            isOneToOne: false;
            referencedRelation: 'sales_orders';
            referencedColumns: ['id'];
          },
        ];
      };
      sales_order_items: {
        Row: {
          id: string;
          organization_id: string;
          sales_order_id: string;
          product_sku: string | null;
          product_name: string;
          quantity: number;
          unit_price: number;
          cost: number | null;
          margin: number | null;
          external_id: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          sales_order_id: string;
          product_sku?: string | null;
          product_name: string;
          quantity?: number;
          unit_price?: number;
          cost?: number | null;
          margin?: number | null;
          external_id?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          sales_order_id?: string;
          product_sku?: string | null;
          product_name?: string;
          quantity?: number;
          unit_price?: number;
          cost?: number | null;
          margin?: number | null;
          external_id?: string | null;
          created_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_order_items_sales_order_id_fkey';
            columns: ['sales_order_id'];
            isOneToOne: false;
            referencedRelation: 'sales_orders';
            referencedColumns: ['id'];
          },
        ];
      };
      sales_orders: {
        Row: {
          id: string;
          organization_id: string;
          deal_id: string | null;
          distributor_id: string | null;
          distributor_branch_id: string | null;
          status: string;
          total_value: number;
          invoice_url: string | null;
          tax_invoice_number: string | null;
          billing_entity: string | null;
          tracking_number: string | null;
          payment_status: string | null;
          commission_status: string | null;
          billed_at: string | null;
          shipped_at: string | null;
          delivered_at: string | null;
          created_at: string;
          updated_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          deal_id?: string | null;
          distributor_id?: string | null;
          distributor_branch_id?: string | null;
          status?: string;
          total_value?: number;
          invoice_url?: string | null;
          tax_invoice_number?: string | null;
          billing_entity?: string | null;
          tracking_number?: string | null;
          payment_status?: string | null;
          commission_status?: string | null;
          billed_at?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          deal_id?: string | null;
          distributor_id?: string | null;
          distributor_branch_id?: string | null;
          status?: string;
          total_value?: number;
          invoice_url?: string | null;
          tax_invoice_number?: string | null;
          billing_entity?: string | null;
          tracking_number?: string | null;
          payment_status?: string | null;
          commission_status?: string | null;
          billed_at?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_orders_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_orders_distributor_id_fkey';
            columns: ['distributor_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_orders_distributor_branch_id_fkey';
            columns: ['distributor_branch_id'];
            isOneToOne: false;
            referencedRelation: 'account_branches';
            referencedColumns: ['id'];
          },
        ];
      };
      scenarios: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          name: string;
          description: string | null;
          year: number | null;
          scenario_data: JsonObject | null;
          fixed_costs: { id: string; name: string; value: number }[];
          variable_costs: { id: string; name: string; value: number }[];
          desired_margin: number;
          headcount: number;
          staff: { role: string; salary: number; count: number; rampUp?: number }[];
          quarterly_percentages: { q1: number; q2: number; q3: number; q4: number };
          payroll_tax: number | null;
          revenue_goal: number | null;
          goal_mode: 'revenue' | 'profit_absolute' | 'profit_percent';
          input_goal_value: number | null;
          seller_weights: { user_id: string; weight: number }[] | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          user_id: string;
          name: string;
          description?: string | null;
          year?: number | null;
          scenario_data?: JsonObject | null;
          fixed_costs?: JsonObject[];
          variable_costs?: JsonObject[];
          desired_margin?: number;
          headcount?: number;
          staff?: JsonObject[];
          quarterly_percentages?: JsonObject;
          payroll_tax?: number | null;
          revenue_goal?: number | null;
          goal_mode?: string | null;
          input_goal_value?: number | null;
          seller_weights?: JsonObject[] | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          user_id?: string;
          name?: string;
          description?: string | null;
          year?: number | null;
          scenario_data?: JsonObject | null;
          fixed_costs?: JsonObject[];
          variable_costs?: JsonObject[];
          desired_margin?: number;
          headcount?: number;
          staff?: JsonObject[];
          quarterly_percentages?: JsonObject;
          payroll_tax?: number | null;
          revenue_goal?: number | null;
          goal_mode?: string | null;
          input_goal_value?: number | null;
          seller_weights?: JsonObject[] | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      service_contracts: {
        Row: {
          id: string;
          organization_id: string;
          account_id: string;
          deal_id: string | null;
          title: string;
          type: string | null;
          start_date: string | null;
          end_date: string | null;
          status: string | null;
          monthly_value: number | null;
          coverage_details: string | null;
          created_by: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          account_id: string;
          deal_id?: string | null;
          title: string;
          type?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          status?: string | null;
          monthly_value?: number | null;
          coverage_details?: string | null;
          created_by?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          account_id?: string;
          deal_id?: string | null;
          title?: string;
          type?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          status?: string | null;
          monthly_value?: number | null;
          coverage_details?: string | null;
          created_by?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'service_contracts_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'service_contracts_deal_id_fkey';
            columns: ['deal_id'];
            isOneToOne: false;
            referencedRelation: 'deals';
            referencedColumns: ['id'];
          },
        ];
      };
      user_badges: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          badge_id: string;
          awarded_at: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id: string;
          badge_id: string;
          awarded_at?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string;
          badge_id?: string;
          awarded_at?: string | null;
          created_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'user_badges_badge_id_fkey';
            columns: ['badge_id'];
            isOneToOne: false;
            referencedRelation: 'gamification_badges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_badges_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      user_scores: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          total_score: number;
          deals_won_count: number;
          revenue_generated: number;
          current_streak: number;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id: string;
          total_score?: number;
          deals_won_count?: number;
          revenue_generated?: number;
          current_streak?: number;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string;
          total_score?: number;
          deals_won_count?: number;
          revenue_generated?: number;
          current_streak?: number;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'user_scores_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      webhooks: {
        Row: {
          id: string;
          organization_id: string;
          url: string;
          events: string[] | null;
          status: string | null;
          secret: string | null;
          configuration_version: number;
          created_at: string;
          last_triggered: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          url: string;
          events?: string[] | null;
          status?: string | null;
          secret?: string | null;
          configuration_version?: number;
          created_at?: string;
          last_triggered?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          url?: string;
          events?: string[] | null;
          status?: string | null;
          secret?: string | null;
          configuration_version?: number;
          created_at?: string;
          last_triggered?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      crm_abandon_storage_upload: {
        Args: { p_org: string; p_actor: string; p_intent: string };
        Returns: JsonObject;
      };
      crm_ack_document_cleanup: {
        Args: { p_org: string; p_actor: string; p_doc: string; p_path: string };
        Returns: JsonObject;
      };
      crm_activity_recommendations: {
        Args: { p_org: string; p_actor: string; p_deal: string | null; p_refresh: boolean };
        Returns: JsonObject;
      };
      crm_apply_goals_atomic: {
        Args: { p_org: string; p_actor: string; p_scenario: string; p_weights: JsonObject[] | null };
        Returns: JsonObject;
      };
      crm_archive_user_atomic: {
        Args: { p_org: string; p_actor: string; p_target: string; p_new_owner: string | null };
        Returns: JsonObject;
      };
      crm_create_invitation_atomic: {
        Args: { p_org: string; p_actor: string; p_email: string; p_role: string };
        Returns: JsonObject;
      };
      crm_redeem_invitation_atomic: {
        Args: { p_invite: string; p_user: string; p_email: string };
        Returns: JsonObject;
      };
      crm_attach_document: {
        Args: { p_org: string; p_actor: string; p_type: string; p_entity: string; p_doc: JsonObject };
        Returns: JsonObject;
      };
      crm_close_deal_atomic: {
        Args: { p_org: string; p_actor: string; p_deal: string; p_evidence: string };
        Returns: JsonObject;
      };
      crm_commission_snapshot: {
        Args: { p_org: string; p_actor: string; p_deal: string };
        Returns: JsonObject;
      };
      crm_commit_commission: {
        Args: { p_org: string; p_actor: string; p_deal: string; p_token: string; p_target: unknown; p_value: number | null };
        Returns: JsonObject;
      };
      crm_commit_deal_analysis: {
        Args: { p_org: string; p_actor: string; p_deal: string; p_token: string; p_result: JsonObject };
        Returns: JsonObject;
      };
      crm_convert_lead_atomic: {
        Args: { p_org: string; p_actor: string; p_lead: string; p_details: JsonObject };
        Returns: JsonObject;
      };
      crm_create_order_atomic: {
        Args: { p_org: string; p_actor: string; p_request: string; p_order: JsonObject; p_items: JsonObject[] };
        Returns: JsonObject;
      };
      crm_create_proposal_draft: {
        Args: { p_org: string; p_actor: string; p_deal: string | null; p_editor: boolean; p_payload: JsonObject };
        Returns: JsonObject;
      };
      crm_deal_analysis_snapshot: {
        Args: { p_org: string; p_actor: string; p_deal: string };
        Returns: JsonObject;
      };
      crm_delete_draft_order: {
        Args: { p_org: string; p_actor: string; p_order: string };
        Returns: JsonObject;
      };
      crm_delete_draft_proposal: {
        Args: { p_org: string; p_actor: string; p_proposal: string };
        Returns: JsonObject;
      };
      crm_delete_empty_record: {
        Args: { p_org: string; p_actor: string; p_kind: string; p_id: string };
        Returns: JsonObject;
      };
      crm_detach_document_atomic: {
        Args: { p_org: string; p_actor: string; p_doc: string };
        Returns: JsonObject;
      };
      crm_duplicate_deal_atomic: {
        Args: { p_org: string; p_actor: string; p_deal: string };
        Returns: JsonObject;
      };
      crm_execute_scheduled_automation: {
        Args: { p_org: string; p_actor: string; p_id: string; p_deal: string; p_day: string; p_revision: string };
        Returns: JsonObject;
      };
      crm_import_price_list: {
        Args: { p_org: string; p_actor: string; p_request: string; p_input: JsonObject; p_expected: JsonObject[] };
        Returns: JsonObject;
      };
      crm_ingest_mail_senders: {
        Args: { p_org: string; p_actor: string; p_senders: JsonObject[] };
        Returns: JsonObject;
      };
      crm_link_invoice_atomic: {
        Args: { p_org: string; p_actor: string; p_order: string; p_expected_status: string; p_path: string; p_number: string; p_installments: JsonObject[] };
        Returns: JsonObject;
      };
      crm_manage_integration_registration: {
        Args: { p_org: string; p_actor: string; p_kind: string; p_mode: string; p_id: string | null; p_fields: JsonObject };
        Returns: JsonObject;
      };
      crm_mutate_automation: {
        Args: { p_org: string; p_actor: string; p_mode: string; p_id: string | null; p_revision: string | null; p_fields: unknown };
        Returns: JsonObject;
      };
      crm_mutate_contact_atomic: {
        Args: { p_org: string; p_actor: string; p_mode: string; p_id: string | null; p_fields: JsonObject };
        Returns: JsonObject;
      };
      crm_mutate_contract_atomic: {
        Args: { p_org: string; p_actor: string; p_mode: string; p_id: string | null; p_version: string | null; p_fields: JsonObject };
        Returns: JsonObject;
      };
      crm_mutate_deal_products: {
        Args: { p_org: string; p_actor: string; p_deal: string | null; p_mode: string; p_payload: JsonObject[] };
        Returns: JsonObject;
      };
      crm_orphan_cleanup: {
        Args: { p_org: string; p_actor: string; p_intent: string; p_ack: boolean; p_path: string };
        Returns: JsonObject;
      };
      crm_plan_scheduled_automations: {
        Args: { p_org: string; p_actor: string; p_limit: number };
        Returns: JsonObject;
      };
      crm_preview_price_list: {
        Args: { p_org: string; p_actor: string; p_input: JsonObject };
        Returns: JsonObject[];
      };
      crm_proposal_ai_context: {
        Args: { p_org: string; p_actor: string; p_deal: string };
        Returns: JsonObject;
      };
      crm_read_automations: {
        Args: { p_org: string; p_actor: string; p_id: string | null };
        Returns: JsonObject;
      };
      crm_read_contracts: {
        Args: { p_org: string; p_actor: string; p_id: string | null };
        Returns: JsonObject;
      };
      crm_read_pipeline_order: {
        Args: { p_org: string; p_actor: string };
        Returns: JsonObject;
      };
      crm_reporting_snapshot: {
        Args: { p_org: string; p_actor: string; p_products: boolean };
        Returns: JsonObject;
      };
      crm_reserve_storage_upload: {
        Args: { p_org: string; p_actor: string; p_type: string; p_entity: string; p_path: string };
        Returns: JsonObject;
      };
      crm_resolve_activity_recommendation: {
        Args: { p_org: string; p_actor: string; p_id: string; p_action: string };
        Returns: JsonObject;
      };
      crm_resolve_contact_suggestion: {
        Args: { p_org: string; p_actor: string; p_suggestion: string; p_action: string; p_account: string | null; p_new_account: JsonObject | null };
        Returns: JsonObject;
      };
      crm_save_account_atomic: {
        Args: { p_org: string; p_actor: string; p_mode: string; p_id: string | null; p_account: JsonObject; p_contacts: JsonObject[] | null; p_branches: JsonObject[] | null };
        Returns: JsonObject;
      };
      crm_save_account_revisioned: {
        Args: { p_org: string; p_actor: string; p_mode: string; p_id: string | null; p_expected_revision: string | null | undefined; p_account: JsonObject; p_contacts: JsonObject[] | null; p_branches: JsonObject[] | null };
        Returns: JsonObject;
      };
      crm_save_personal_scenario: {
        Args: { p_org: string; p_actor: string; p_fields: JsonObject };
        Returns: JsonObject;
      };
      crm_save_pipeline_order: {
        Args: { p_org: string; p_actor: string; p_expected_revision: string | null; p_order: string[] };
        Returns: JsonObject;
      };
      crm_sd_account_context_v2: {
        Args: { p_actor: string; p_organization: string; p_account: string };
        Returns: ServiceDeskAccountContext & { success: boolean };
      };
      crm_sd_acknowledge_escalation: {
        Args: { p_organization: string; p_actor: string; p_ticket: string; p_escalation: string };
        Returns: JsonObject;
      };
      crm_sd_add_comment_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_body: string; p_visibility: string };
        Returns: JsonObject;
      };
      crm_sd_assign_ticket_v2: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_expected: string | null; p_assignee: string | null };
        Returns: JsonObject;
      };
      crm_sd_attachment_path_v1: {
        Args: { p_actor: string; p_organization: string; p_attachment: string };
        Returns: JsonObject;
      };
      crm_sd_check_attachment_ticket_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string };
        Returns: boolean;
      };
      crm_sd_create_knowledge_v1: {
        Args: { p_actor: string; p_organization: string; p_account: string | null; p_title: string; p_content: string; p_visibility: string };
        Returns: JsonObject;
      };
      crm_sd_create_sla_calendar_v1: {
        Args: { p_actor: string; p_organization: string; p_name: string; p_timezone: string; p_kind: string; p_weekdays: number[]; p_start_minute: number; p_end_minute: number; p_holidays: string[] };
        Returns: JsonObject;
      };
      crm_sd_create_sla_rule_v1: {
        Args: { p_actor: string; p_organization: string; p_contract: string; p_calendar: string; p_priority: string; p_first: number; p_update: number; p_resolution: number };
        Returns: JsonObject;
      };
      crm_sd_create_ticket_v1: {
        Args: { p_actor: string; p_organization: string; p_account: string; p_contract: string | null; p_subject: string; p_description: string | null; p_priority: string };
        Returns: JsonObject;
      };
      crm_sd_execute_escalation: {
        Args: { p_organization: string; p_actor: string; p_recipient: string; p_ticket: string; p_milestone: string; p_due_at: string };
        Returns: JsonObject;
      };
      crm_sd_link_knowledge_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_article: string };
        Returns: JsonObject;
      };
      crm_sd_list_attachments_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string };
        Returns: JsonObject[];
      };
      crm_sd_list_knowledge_v1: {
        Args: { p_actor: string; p_organization: string };
        Returns: JsonObject[];
      };
      crm_sd_list_tickets_v1: {
        Args: { p_actor: string; p_organization: string };
        Returns: JsonObject[];
      };
      crm_sd_plan_escalations: {
        Args: { p_organization: string; p_actor: string; p_recipient: string; p_limit: number };
        Returns: JsonObject;
      };
      crm_sd_record_time_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_minutes: number; p_description: string };
        Returns: JsonObject;
      };
      crm_sd_register_attachment_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_object_key: string; p_filename: string; p_mime: string; p_size: number };
        Returns: JsonObject;
      };
      crm_sd_ticket_detail_v2: {
        Args: { p_actor: string; p_organization: string; p_ticket: string };
        Returns: ServiceDeskDetail & { success: boolean; [key: string]: unknown };
      };
      crm_sd_transition_knowledge_v1: {
        Args: { p_actor: string; p_organization: string; p_article: string; p_expected: number; p_next: string };
        Returns: JsonObject;
      };
      crm_sd_transition_ticket_v1: {
        Args: { p_actor: string; p_organization: string; p_ticket: string; p_expected: string; p_next: string };
        Returns: JsonObject;
      };
      crm_sd_update_knowledge_v1: {
        Args: { p_actor: string; p_organization: string; p_article: string; p_expected: number; p_title: string; p_content: string; p_visibility: string };
        Returns: JsonObject;
      };
      crm_sd_workspace_v2: {
        Args: { p_actor: string; p_organization: string };
        Returns: JsonObject;
      };
      crm_storage_maintenance_snapshot: {
        Args: { p_org: string; p_actor: string; p_limit: number };
        Returns: JsonObject;
      };
      crm_update_deal_atomic: {
        Args: { p_org: string; p_actor: string; p_deal: string; p_updates: JsonObject };
        Returns: JsonObject;
      };
      crm_update_proposal_lifecycle: {
        Args: { p_org: string; p_actor: string; p_proposal: string; p_updates: JsonObject };
        Returns: JsonObject;
      };
      crm_update_sales_state: {
        Args: { p_org: string; p_actor: string; p_id: string; p_kind: string; p_updates: JsonObject };
        Returns: JsonObject;
      };
      get_deal_room_by_token: {
        Args: { token_input: string };
        Returns: {
          room: { id: string; theme_color: string; company_logo_url?: string };
          deal: {
            title: string;
            value: number;
            company: string;
            expected_close_date: string;
            owner: { name: string; email: string; phone?: string; avatar?: string };
            products: Array<Record<string, unknown>>;
          };
          [key: string]: unknown;
        };
      };
      get_jwt_org_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      get_next_proposal_number: {
        Args: { p_organization_id: string };
        Returns: string;
      };
      get_proposal_by_public_token: {
        Args: { token_input: string };
        Returns: JsonObject;
      };
      normalize_casing: {
        Args: { text_val: string };
        Returns: string;
      };
      sign_proposal: {
        Args: {
          token_input: string;
          signature_data_input: string;
          signature_type_input: string;
          signer_name_input: string;
          signer_email_input: string;
          signer_company_input?: string | null;
          signer_title_input?: string | null;
          signer_ip_input?: string | null;
          user_agent_input?: string | null;
        };
        Returns: JsonObject;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];

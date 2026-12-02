export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          actiune: string
          admin_email: string
          admin_id: string
          created_at: string
          detalii: Json | null
          id: string
          target_id: string | null
          target_label: string | null
          target_type: string | null
        }
        Insert: {
          actiune: string
          admin_email: string
          admin_id: string
          created_at?: string
          detalii?: Json | null
          id?: string
          target_id?: string | null
          target_label?: string | null
          target_type?: string | null
        }
        Update: {
          actiune?: string
          admin_email?: string
          admin_id?: string
          created_at?: string
          detalii?: Json | null
          id?: string
          target_id?: string | null
          target_label?: string | null
          target_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings: {
        Row: {
          cheie: string
          descriere: string | null
          updated_at: string
          valoare: string
        }
        Insert: {
          cheie: string
          descriere?: string | null
          updated_at?: string
          valoare: string
        }
        Update: {
          cheie?: string
          descriere?: string | null
          updated_at?: string
          valoare?: string
        }
        Relationships: []
      }
      angajat_activitati: {
        Row: {
          actiune: string
          angajat_id: string | null
          created_at: string
          detalii: Json | null
          id: string
          owner_profile_id: string
          statie_id: string
        }
        Insert: {
          actiune: string
          angajat_id?: string | null
          created_at?: string
          detalii?: Json | null
          id?: string
          owner_profile_id: string
          statie_id: string
        }
        Update: {
          actiune?: string
          angajat_id?: string | null
          created_at?: string
          detalii?: Json | null
          id?: string
          owner_profile_id?: string
          statie_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "angajat_activitati_angajat_id_fkey"
            columns: ["angajat_id"]
            isOneToOne: false
            referencedRelation: "angajati"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "angajat_activitati_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "angajat_activitati_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      angajati: {
        Row: {
          activ: boolean
          created_at: string
          email: string | null
          functie: string | null
          id: string
          nume: string
          permisiuni: Json | null
          profile_id: string | null
          statie_id: string
          telefon: string | null
          updated_at: string
        }
        Insert: {
          activ?: boolean
          created_at?: string
          email?: string | null
          functie?: string | null
          id?: string
          nume: string
          permisiuni?: Json | null
          profile_id?: string | null
          statie_id: string
          telefon?: string | null
          updated_at?: string
        }
        Update: {
          activ?: boolean
          created_at?: string
          email?: string | null
          functie?: string | null
          id?: string
          nume?: string
          permisiuni?: Json | null
          profile_id?: string | null
          statie_id?: string
          telefon?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "angajati_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "angajati_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      clienti: {
        Row: {
          sms_optin_la: string | null
          sms_optin_sursa: string | null
          adresa: string | null
          cnp: string | null
          created_at: string
          email: string | null
          id: string
          nume: string
          observatii: string | null
          prenume: string | null
          sms_optin: boolean
          statie_id: string
          telefon: string
          updated_at: string
        }
        Insert: {
          sms_optin_la?: string | null
          sms_optin_sursa?: string | null
          adresa?: string | null
          cnp?: string | null
          created_at?: string
          email?: string | null
          id?: string
          nume: string
          observatii?: string | null
          prenume?: string | null
          sms_optin?: boolean
          statie_id: string
          telefon: string
          updated_at?: string
        }
        Update: {
          sms_optin_la?: string | null
          sms_optin_sursa?: string | null
          adresa?: string | null
          cnp?: string | null
          created_at?: string
          email?: string | null
          id?: string
          nume?: string
          observatii?: string | null
          prenume?: string | null
          sms_optin?: boolean
          statie_id?: string
          telefon?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clienti_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      documente_vehicule: {
        Row: {
          categorie: string
          creat_de: string | null
          created_at: string
          data_document: string | null
          data_expirare: string | null
          descriere: string | null
          fisier_marime: number | null
          fisier_nume: string | null
          fisier_path: string | null
          fisier_tip: string | null
          fisier_url: string | null
          id: string
          statie_id: string
          tip_document: string
          titlu: string
          updated_at: string
          vehicul_id: string
        }
        Insert: {
          categorie?: string
          creat_de?: string | null
          created_at?: string
          data_document?: string | null
          data_expirare?: string | null
          descriere?: string | null
          fisier_marime?: number | null
          fisier_nume?: string | null
          fisier_path?: string | null
          fisier_tip?: string | null
          fisier_url?: string | null
          id?: string
          statie_id: string
          tip_document: string
          titlu: string
          updated_at?: string
          vehicul_id: string
        }
        Update: {
          categorie?: string
          creat_de?: string | null
          created_at?: string
          data_document?: string | null
          data_expirare?: string | null
          descriere?: string | null
          fisier_marime?: number | null
          fisier_nume?: string | null
          fisier_path?: string | null
          fisier_tip?: string | null
          fisier_url?: string | null
          id?: string
          statie_id?: string
          tip_document?: string
          titlu?: string
          updated_at?: string
          vehicul_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documente_vehicule_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documente_vehicule_vehicul_id_fkey"
            columns: ["vehicul_id"]
            isOneToOne: false
            referencedRelation: "vehicule"
            referencedColumns: ["id"]
          },
        ]
      }
      date_facturare: {
        Row: {
          adresa: string
          created_at: string
          cod_postal: string | null
          cui: string
          denumire: string
          judet: string | null
          localitate: string
          nr_reg_com: string | null
          platitor_tva: boolean
          profile_id: string
          updated_at: string
          verificat_la: string
        }
        Insert: {
          adresa: string
          created_at?: string
          cod_postal?: string | null
          cui: string
          denumire: string
          judet?: string | null
          localitate: string
          nr_reg_com?: string | null
          platitor_tva?: boolean
          profile_id: string
          updated_at?: string
          verificat_la?: string
        }
        Update: {
          adresa?: string
          created_at?: string
          cod_postal?: string | null
          cui?: string
          denumire?: string
          judet?: string | null
          localitate?: string
          nr_reg_com?: string | null
          platitor_tva?: boolean
          profile_id?: string
          updated_at?: string
          verificat_la?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_facturare_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      facturi: {
        Row: {
          actualizata_la: string
          created_at: string | null
          descriere: string | null
          emisa_la: string | null
          eroare: string | null
          id: string
          incercari: number
          moneda: string
          platita_la: string | null
          profile_id: string | null
          referinta: string
          smartbill_numar: string | null
          smartbill_serie: string | null
          stare: string
          suma: number
          tip: string
          trimisa_la: string | null
        }
        Insert: {
          actualizata_la?: string
          created_at?: string | null
          descriere?: string | null
          emisa_la?: string | null
          eroare?: string | null
          id?: string
          incercari?: number
          moneda?: string
          platita_la?: string | null
          profile_id?: string | null
          referinta: string
          smartbill_numar?: string | null
          smartbill_serie?: string | null
          stare?: string
          suma: number
          tip: string
          trimisa_la?: string | null
        }
        Update: {
          actualizata_la?: string
          created_at?: string | null
          descriere?: string | null
          emisa_la?: string | null
          eroare?: string | null
          id?: string
          incercari?: number
          moneda?: string
          platita_la?: string | null
          profile_id?: string | null
          referinta?: string
          smartbill_numar?: string | null
          smartbill_serie?: string | null
          stare?: string
          suma?: number
          tip?: string
          trimisa_la?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facturi_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesaje: {
        Row: {
          client_id: string | null
          cost_smso: number | null
          created_at: string
          directie: Database["public"]["Enums"]["directie_mesaj"]
          id: string
          mesaj: string
          programare_id: string | null
          segmente: number | null
          smso_token: string | null
          statie_id: string
          status: Database["public"]["Enums"]["status_mesaj"]
          telefon: string
          tip: Database["public"]["Enums"]["canal_comunicare"]
        }
        Insert: {
          client_id?: string | null
          cost_smso?: number | null
          created_at?: string
          directie?: Database["public"]["Enums"]["directie_mesaj"]
          id?: string
          mesaj: string
          programare_id?: string | null
          segmente?: number | null
          smso_token?: string | null
          statie_id: string
          status?: Database["public"]["Enums"]["status_mesaj"]
          telefon: string
          tip?: Database["public"]["Enums"]["canal_comunicare"]
        }
        Update: {
          client_id?: string | null
          cost_smso?: number | null
          created_at?: string
          directie?: Database["public"]["Enums"]["directie_mesaj"]
          id?: string
          mesaj?: string
          programare_id?: string | null
          segmente?: number | null
          smso_token?: string | null
          statie_id?: string
          status?: Database["public"]["Enums"]["status_mesaj"]
          telefon?: string
          tip?: Database["public"]["Enums"]["canal_comunicare"]
        }
        Relationships: [
          {
            foreignKeyName: "mesaje_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesaje_programare_id_fkey"
            columns: ["programare_id"]
            isOneToOne: false
            referencedRelation: "programari"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesaje_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      notificari: {
        Row: {
          citita: boolean
          created_at: string
          id: string
          mesaj: string
          profile_id: string
          tip: string
          titlu: string
        }
        Insert: {
          citita?: boolean
          created_at?: string
          id?: string
          mesaj: string
          profile_id: string
          tip?: string
          titlu: string
        }
        Update: {
          citita?: boolean
          created_at?: string
          id?: string
          mesaj?: string
          profile_id?: string
          tip?: string
          titlu?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificari_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      poze_incarcari_emise: {
        Row: {
          actualizat_la: string
          octeti: number
          owner_id: string
          zi: string
        }
        Insert: {
          actualizat_la?: string
          octeti?: number
          owner_id: string
          zi: string
        }
        Update: {
          actualizat_la?: string
          octeti?: number
          owner_id?: string
          zi?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          consimtamant_marketing_la: string | null
          avatar_url: string | null
          billing_cycle: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          is_admin: boolean
          onboarding_completed: boolean
          owner_profile_id: string | null
          phone: string | null
          plan: string
          plan_oferit_fara_sms: boolean
          plan_oferit_pana_la: string | null
          role: string
          sms_credit: number
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          subscription_ends_at: string | null
          subscription_status: string
          suspend_reason: string | null
          suspended_at: string | null
          trial_expires_at: string
          trial_fara_sms: boolean
          updated_at: string
        }
        Insert: {
          consimtamant_marketing_la?: string | null
          avatar_url?: string | null
          billing_cycle?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          is_admin?: boolean
          onboarding_completed?: boolean
          owner_profile_id?: string | null
          phone?: string | null
          plan?: string
          plan_oferit_fara_sms?: boolean
          plan_oferit_pana_la?: string | null
          role?: string
          sms_credit?: number
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_ends_at?: string | null
          subscription_status?: string
          suspend_reason?: string | null
          suspended_at?: string | null
          trial_expires_at?: string
          trial_fara_sms?: boolean
          updated_at?: string
        }
        Update: {
          consimtamant_marketing_la?: string | null
          avatar_url?: string | null
          billing_cycle?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          is_admin?: boolean
          onboarding_completed?: boolean
          owner_profile_id?: string | null
          phone?: string | null
          plan?: string
          plan_oferit_fara_sms?: boolean
          plan_oferit_pana_la?: string | null
          role?: string
          sms_credit?: number
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_ends_at?: string | null
          subscription_status?: string
          suspend_reason?: string | null
          suspended_at?: string | null
          trial_expires_at?: string
          trial_fara_sms?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      programari: {
        Row: {
          sursa: string
          recenzie_trimisa_la: string | null
          angajat_id: string | null
          client_id: string
          created_at: string
          data_programare: string
          id: string
          observatii: string | null
          ora_sfarsit: string
          ora_start: string
          pret: number | null
          sms_confirmare_trimis: boolean
          sms_reminder_trimis: boolean
          statie_id: string
          status: Database["public"]["Enums"]["status_programare"]
          tip_serviciu: string
          updated_at: string
          vehicul_id: string
        }
        Insert: {
          sursa?: string
          recenzie_trimisa_la?: string | null
          angajat_id?: string | null
          client_id: string
          created_at?: string
          data_programare: string
          id?: string
          observatii?: string | null
          ora_sfarsit: string
          ora_start: string
          pret?: number | null
          sms_confirmare_trimis?: boolean
          sms_reminder_trimis?: boolean
          statie_id: string
          status?: Database["public"]["Enums"]["status_programare"]
          tip_serviciu?: string
          updated_at?: string
          vehicul_id: string
        }
        Update: {
          sursa?: string
          recenzie_trimisa_la?: string | null
          angajat_id?: string | null
          client_id?: string
          created_at?: string
          data_programare?: string
          id?: string
          observatii?: string | null
          ora_sfarsit?: string
          ora_start?: string
          pret?: number | null
          sms_confirmare_trimis?: boolean
          sms_reminder_trimis?: boolean
          statie_id?: string
          status?: Database["public"]["Enums"]["status_programare"]
          tip_serviciu?: string
          updated_at?: string
          vehicul_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "programari_angajat_id_fkey"
            columns: ["angajat_id"]
            isOneToOne: false
            referencedRelation: "angajati"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_vehicul_id_fkey"
            columns: ["vehicul_id"]
            isOneToOne: false
            referencedRelation: "vehicule"
            referencedColumns: ["id"]
          },
        ]
      }
      programari_poze: {
        Row: {
          expira_la: string
          facuta_la: string | null
          id: string
          inaltime: number | null
          incarcata_de: string | null
          incarcata_la: string
          latime: number | null
          marime_bytes: number
          mime: string
          motiv_stergere: string | null
          programare_id: string
          r2_key: string
          r2_key_thumb: string | null
          statie_id: string
          sters_de: string | null
          sters_la: string | null
        }
        Insert: {
          expira_la?: string
          facuta_la?: string | null
          id?: string
          inaltime?: number | null
          incarcata_de?: string | null
          incarcata_la?: string
          latime?: number | null
          marime_bytes: number
          mime?: string
          motiv_stergere?: string | null
          programare_id: string
          r2_key: string
          r2_key_thumb?: string | null
          statie_id: string
          sters_de?: string | null
          sters_la?: string | null
        }
        Update: {
          expira_la?: string
          facuta_la?: string | null
          id?: string
          inaltime?: number | null
          incarcata_de?: string | null
          incarcata_la?: string
          latime?: number | null
          marime_bytes?: number
          mime?: string
          motiv_stergere?: string | null
          programare_id?: string
          r2_key?: string
          r2_key_thumb?: string | null
          statie_id?: string
          sters_de?: string | null
          sters_la?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "programari_poze_incarcata_de_fkey"
            columns: ["incarcata_de"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_poze_programare_id_fkey"
            columns: ["programare_id"]
            isOneToOne: false
            referencedRelation: "programari"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_poze_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programari_poze_sters_de_fkey"
            columns: ["sters_de"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prospectare_sms_log: {
        Row: {
          eroare: string | null
          id: string
          mesaj: string
          smso_id: string | null
          statie_rar_id: string
          status: string
          telefon: string
          trimis_la: string | null
        }
        Insert: {
          eroare?: string | null
          id?: string
          mesaj: string
          smso_id?: string | null
          statie_rar_id: string
          status?: string
          telefon: string
          trimis_la?: string | null
        }
        Update: {
          eroare?: string | null
          id?: string
          mesaj?: string
          smso_id?: string | null
          statie_rar_id?: string
          status?: string
          telefon?: string
          trimis_la?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospectare_sms_log_statie_rar_id_fkey"
            columns: ["statie_rar_id"]
            isOneToOne: false
            referencedRelation: "statii_rar"
            referencedColumns: ["id"]
          },
        ]
      }
      r2_chei_de_sters: {
        Row: {
          cheie: string
          creat_la: string
          incercari: number
          ultima_eroare: string | null
        }
        Insert: {
          cheie: string
          creat_la?: string
          incercari?: number
          ultima_eroare?: string | null
        }
        Update: {
          cheie?: string
          creat_la?: string
          incercari?: number
          ultima_eroare?: string | null
        }
        Relationships: []
      }
      remindere: {
        Row: {
          anulat_manual: boolean
          canal: Database["public"]["Enums"]["canal_comunicare"]
          client_id: string
          created_at: string
          data_trimitere: string
          eroare: string | null
          id: string
          mesaj: string | null
          programare_id: string | null
          programat_la: string | null
          statie_id: string
          status: string
          tip: Database["public"]["Enums"]["tip_reminder"]
          trimis: boolean
          trimis_la: string | null
          vehicul_id: string
        }
        Insert: {
          anulat_manual?: boolean
          canal?: Database["public"]["Enums"]["canal_comunicare"]
          client_id: string
          created_at?: string
          data_trimitere: string
          eroare?: string | null
          id?: string
          mesaj?: string | null
          programare_id?: string | null
          programat_la?: string | null
          statie_id: string
          status?: string
          tip: Database["public"]["Enums"]["tip_reminder"]
          trimis?: boolean
          trimis_la?: string | null
          vehicul_id: string
        }
        Update: {
          anulat_manual?: boolean
          canal?: Database["public"]["Enums"]["canal_comunicare"]
          client_id?: string
          created_at?: string
          data_trimitere?: string
          eroare?: string | null
          id?: string
          mesaj?: string | null
          programare_id?: string | null
          programat_la?: string | null
          statie_id?: string
          status?: string
          tip?: Database["public"]["Enums"]["tip_reminder"]
          trimis?: boolean
          trimis_la?: string | null
          vehicul_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "remindere_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remindere_programare_id_fkey"
            columns: ["programare_id"]
            isOneToOne: false
            referencedRelation: "programari"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remindere_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remindere_vehicul_id_fkey"
            columns: ["vehicul_id"]
            isOneToOne: false
            referencedRelation: "vehicule"
            referencedColumns: ["id"]
          },
        ]
      }
      rezultate_itp: {
        Row: {
          created_at: string
          data_inspectie: string
          expirare_noua: string | null
          id: string
          inspector: string | null
          observatii_tehnice: string | null
          programare_id: string
          rezultat: Database["public"]["Enums"]["rezultat_itp"]
        }
        Insert: {
          created_at?: string
          data_inspectie: string
          expirare_noua?: string | null
          id?: string
          inspector?: string | null
          observatii_tehnice?: string | null
          programare_id: string
          rezultat: Database["public"]["Enums"]["rezultat_itp"]
        }
        Update: {
          created_at?: string
          data_inspectie?: string
          expirare_noua?: string | null
          id?: string
          inspector?: string | null
          observatii_tehnice?: string | null
          programare_id?: string
          rezultat?: Database["public"]["Enums"]["rezultat_itp"]
        }
        Relationships: [
          {
            foreignKeyName: "rezultate_itp_programare_id_fkey"
            columns: ["programare_id"]
            isOneToOne: true
            referencedRelation: "programari"
            referencedColumns: ["id"]
          },
        ]
      }
      setari_statie: {
        Row: {
          created_at: string
          google_review_url: string | null
          id: string
          recenzii_activ: boolean | null
          reminder_1_zi: boolean
          reminder_15_zile: boolean
          reminder_30_zile: boolean
          reminder_3_zile: boolean
          reminder_7_zile: boolean
          reminder_expirat: boolean
          reminder_confirmare: boolean
          reminder_ziua_programarii: boolean
          sms_activ: boolean
          statie_id: string
          tarife: Json
          template_confirmare: string | null
          template_itp_1_zi: string | null
          template_itp_30_zile: string | null
          template_itp_3_zile: string | null
          template_itp_7_zile: string | null
          template_reminder_zi: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          google_review_url?: string | null
          id?: string
          recenzii_activ?: boolean | null
          reminder_1_zi?: boolean
          reminder_15_zile?: boolean
          reminder_30_zile?: boolean
          reminder_3_zile?: boolean
          reminder_7_zile?: boolean
          reminder_expirat?: boolean
          reminder_confirmare?: boolean
          reminder_ziua_programarii?: boolean
          sms_activ?: boolean
          statie_id: string
          tarife?: Json
          template_confirmare?: string | null
          template_itp_1_zi?: string | null
          template_itp_30_zile?: string | null
          template_itp_3_zile?: string | null
          template_itp_7_zile?: string | null
          template_reminder_zi?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          google_review_url?: string | null
          id?: string
          recenzii_activ?: boolean | null
          reminder_1_zi?: boolean
          reminder_15_zile?: boolean
          reminder_30_zile?: boolean
          reminder_3_zile?: boolean
          reminder_7_zile?: boolean
          reminder_expirat?: boolean
          reminder_confirmare?: boolean
          reminder_ziua_programarii?: boolean
          sms_activ?: boolean
          statie_id?: string
          tarife?: Json
          template_confirmare?: string | null
          template_itp_1_zi?: string | null
          template_itp_30_zile?: string | null
          template_itp_3_zile?: string | null
          template_itp_7_zile?: string | null
          template_reminder_zi?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "setari_statie_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: true
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      sloturi_blocate: {
        Row: {
          created_at: string
          data: string
          id: string
          motiv: string | null
          ora_sfarsit: string
          ora_start: string
          statie_id: string
        }
        Insert: {
          created_at?: string
          data: string
          id?: string
          motiv?: string | null
          ora_sfarsit: string
          ora_start: string
          statie_id: string
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          motiv?: string | null
          ora_sfarsit?: string
          ora_start?: string
          statie_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sloturi_blocate_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      smart_page: {
        Row: {
          activa: boolean
          banner_url: string | null
          chatbot_qa: Json | null
          created_at: string | null
          culoare_primara: string | null
          galerie_urls: string[] | null
          id: string
          logo_url: string | null
          sectiuni_ordine: Json | null
          seo_description: string | null
          servicii: Json | null
          statie_id: string
          tagline: string | null
          updated_at: string | null
          whatsapp_nr: string | null
        }
        Insert: {
          activa?: boolean
          banner_url?: string | null
          chatbot_qa?: Json | null
          created_at?: string | null
          culoare_primara?: string | null
          galerie_urls?: string[] | null
          id?: string
          logo_url?: string | null
          sectiuni_ordine?: Json | null
          seo_description?: string | null
          servicii?: Json | null
          statie_id: string
          tagline?: string | null
          updated_at?: string | null
          whatsapp_nr?: string | null
        }
        Update: {
          activa?: boolean
          banner_url?: string | null
          chatbot_qa?: Json | null
          created_at?: string | null
          culoare_primara?: string | null
          galerie_urls?: string[] | null
          id?: string
          logo_url?: string | null
          sectiuni_ordine?: Json | null
          seo_description?: string | null
          servicii?: Json | null
          statie_id?: string
          tagline?: string | null
          updated_at?: string | null
          whatsapp_nr?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "smart_page_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: true
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      smart_page_views: {
        Row: {
          device: string
          id: string
          source: string
          statie_id: string
          viewed_at: string
        }
        Insert: {
          device?: string
          id?: string
          source?: string
          statie_id: string
          viewed_at?: string
        }
        Update: {
          device?: string
          id?: string
          source?: string
          statie_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "smart_page_views_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_purchases: {
        Row: {
          cantitate: number
          completed_at: string | null
          created_at: string | null
          id: string
          pret_total: number
          profile_id: string
          status: string
          stripe_payment_intent: string | null
          stripe_session_id: string
        }
        Insert: {
          cantitate: number
          completed_at?: string | null
          created_at?: string | null
          id?: string
          pret_total: number
          profile_id: string
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id: string
        }
        Update: {
          cantitate?: number
          completed_at?: string | null
          created_at?: string | null
          id?: string
          pret_total?: number
          profile_id?: string
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sms_purchases_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_quota: {
        Row: {
          id: string
          luna: string
          profile_id: string
          sms_limita: number
          sms_trimise: number
        }
        Insert: {
          id?: string
          luna: string
          profile_id: string
          sms_limita?: number
          sms_trimise?: number
        }
        Update: {
          id?: string
          luna?: string
          profile_id?: string
          sms_limita?: number
          sms_trimise?: number
        }
        Relationships: [
          {
            foreignKeyName: "sms_quota_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_templates: {
        Row: {
          created_at: string | null
          id: string
          mesaj: string
          statie_id: string | null
          tip: Database["public"]["Enums"]["tip_reminder"]
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          mesaj: string
          statie_id?: string | null
          tip: Database["public"]["Enums"]["tip_reminder"]
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          mesaj?: string
          statie_id?: string | null
          tip?: Database["public"]["Enums"]["tip_reminder"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_templates_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
      statii: {
        Row: {
          blocata_de_admin: boolean
          activa: boolean
          adresa: string | null
          afiseaza_program: boolean
          afiseaza_tarife: boolean
          booking_activ: boolean
          cod_postal: string | null
          created_at: string
          cui: string | null
          culoare: string
          durata_slot_minute: number
          email: string | null
          id: string
          instructiuni_client: string | null
          judet: string | null
          lat: number | null
          lng: number | null
          localitate: string | null
          logo_url: string | null
          mesaj_intampinare: string | null
          nr_autorizatie_rar: string | null
          nr_linii: number
          nume: string
          oras: string | null
          owner_id: string
          program_lucru: Json | null
          slug: string
          telefon: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          blocata_de_admin?: boolean
          activa?: boolean
          adresa?: string | null
          afiseaza_program?: boolean
          afiseaza_tarife?: boolean
          booking_activ?: boolean
          cod_postal?: string | null
          created_at?: string
          cui?: string | null
          culoare?: string
          durata_slot_minute?: number
          email?: string | null
          id?: string
          instructiuni_client?: string | null
          judet?: string | null
          lat?: number | null
          lng?: number | null
          localitate?: string | null
          logo_url?: string | null
          mesaj_intampinare?: string | null
          nr_autorizatie_rar?: string | null
          nr_linii?: number
          nume: string
          oras?: string | null
          owner_id: string
          program_lucru?: Json | null
          slug: string
          telefon?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          blocata_de_admin?: boolean
          activa?: boolean
          adresa?: string | null
          afiseaza_program?: boolean
          afiseaza_tarife?: boolean
          booking_activ?: boolean
          cod_postal?: string | null
          created_at?: string
          cui?: string | null
          culoare?: string
          durata_slot_minute?: number
          email?: string | null
          id?: string
          instructiuni_client?: string | null
          judet?: string | null
          lat?: number | null
          lng?: number | null
          localitate?: string | null
          logo_url?: string | null
          mesaj_intampinare?: string | null
          nr_autorizatie_rar?: string | null
          nr_linii?: number
          nume?: string
          oras?: string | null
          owner_id?: string
          program_lucru?: Json | null
          slug?: string
          telefon?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statii_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      statii_rar: {
        Row: {
          adresa: string | null
          clase_autorizare: string | null
          cod_fiscal: string | null
          cod_statie: string
          created_at: string | null
          data_valabilitate_sfarsit: string | null
          denumire: string
          email: string | null
          gps_lat: string | null
          gps_lng: string | null
          id: string
          judet: string | null
          localitate: string | null
          nr_linii: number | null
          persoana_contact: string | null
          status_autorizare: string | null
          telefon: string | null
          website: string | null
        }
        Insert: {
          adresa?: string | null
          clase_autorizare?: string | null
          cod_fiscal?: string | null
          cod_statie: string
          created_at?: string | null
          data_valabilitate_sfarsit?: string | null
          denumire: string
          email?: string | null
          gps_lat?: string | null
          gps_lng?: string | null
          id?: string
          judet?: string | null
          localitate?: string | null
          nr_linii?: number | null
          persoana_contact?: string | null
          status_autorizare?: string | null
          telefon?: string | null
          website?: string | null
        }
        Update: {
          adresa?: string | null
          clase_autorizare?: string | null
          cod_fiscal?: string | null
          cod_statie?: string
          created_at?: string | null
          data_valabilitate_sfarsit?: string | null
          denumire?: string
          email?: string | null
          gps_lat?: string | null
          gps_lng?: string | null
          id?: string
          judet?: string | null
          localitate?: string | null
          nr_linii?: number | null
          persoana_contact?: string | null
          status_autorizare?: string | null
          telefon?: string | null
          website?: string | null
        }
        Relationships: []
      }
      statii_rar_crm: {
        Row: {
          canal_contact: Database["public"]["Enums"]["canal_contact_crm"] | null
          data_contact: string | null
          id: string
          note: string | null
          statie_rar_id: string
          status: Database["public"]["Enums"]["status_crm"]
          updated_at: string | null
        }
        Insert: {
          canal_contact?: Database["public"]["Enums"]["canal_contact_crm"] | null
          data_contact?: string | null
          id?: string
          note?: string | null
          statie_rar_id: string
          status?: Database["public"]["Enums"]["status_crm"]
          updated_at?: string | null
        }
        Update: {
          canal_contact?: Database["public"]["Enums"]["canal_contact_crm"] | null
          data_contact?: string | null
          id?: string
          note?: string | null
          statie_rar_id?: string
          status?: Database["public"]["Enums"]["status_crm"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statii_rar_crm_statie_rar_id_fkey"
            columns: ["statie_rar_id"]
            isOneToOne: true
            referencedRelation: "statii_rar"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          billing_cycle: string
          canceled_at: string | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          id: string
          plan: string
          profile_id: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string | null
        }
        Insert: {
          billing_cycle?: string
          canceled_at?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan: string
          profile_id: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
        }
        Update: {
          billing_cycle?: string
          canceled_at?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan?: string
          profile_id?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tichete: {
        Row: {
          categorie: string
          created_at: string
          id: string
          prioritate: string
          profile_id: string
          status: string
          titlu: string
          updated_at: string
        }
        Insert: {
          categorie?: string
          created_at?: string
          id?: string
          prioritate?: string
          profile_id: string
          status?: string
          titlu: string
          updated_at?: string
        }
        Update: {
          categorie?: string
          created_at?: string
          id?: string
          prioritate?: string
          profile_id?: string
          status?: string
          titlu?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tichete_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tichete_mesaje: {
        Row: {
          created_at: string
          id: string
          is_admin: boolean
          mesaj: string
          profile_id: string | null
          tichet_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_admin?: boolean
          mesaj: string
          profile_id?: string | null
          tichet_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_admin?: boolean
          mesaj?: string
          profile_id?: string | null
          tichet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tichete_mesaje_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tichete_mesaje_tichet_id_fkey"
            columns: ["tichet_id"]
            isOneToOne: false
            referencedRelation: "tichete"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicule: {
        Row: {
          an_fabricatie: number | null
          capacitate_cilindrica: number | null
          client_id: string
          combustibil: string | null
          created_at: string
          cui_firma: string | null
          culoare: string | null
          denumire_firma: string | null
          expirare_iscir: string | null
          expirare_itp: string | null
          expirare_rca: string | null
          expirare_revizie: string | null
          expirare_rovinieta: string | null
          expirare_tahograf: string | null
          id: string
          kilometraj: number | null
          marca: string | null
          masa_maxima: number | null
          model: string | null
          note_interne: string | null
          nr_inmatriculare: string
          observatii: string | null
          serie_sasiu: string | null
          statie_id: string
          tip_proprietar: string | null
          tip_vehicul: string | null
          updated_at: string
          vin: string | null
        }
        Insert: {
          an_fabricatie?: number | null
          capacitate_cilindrica?: number | null
          client_id: string
          combustibil?: string | null
          created_at?: string
          cui_firma?: string | null
          culoare?: string | null
          denumire_firma?: string | null
          expirare_iscir?: string | null
          expirare_itp?: string | null
          expirare_rca?: string | null
          expirare_revizie?: string | null
          expirare_rovinieta?: string | null
          expirare_tahograf?: string | null
          id?: string
          kilometraj?: number | null
          marca?: string | null
          masa_maxima?: number | null
          model?: string | null
          note_interne?: string | null
          nr_inmatriculare: string
          observatii?: string | null
          serie_sasiu?: string | null
          statie_id: string
          tip_proprietar?: string | null
          tip_vehicul?: string | null
          updated_at?: string
          vin?: string | null
        }
        Update: {
          an_fabricatie?: number | null
          capacitate_cilindrica?: number | null
          client_id?: string
          combustibil?: string | null
          created_at?: string
          cui_firma?: string | null
          culoare?: string | null
          denumire_firma?: string | null
          expirare_iscir?: string | null
          expirare_itp?: string | null
          expirare_rca?: string | null
          expirare_revizie?: string | null
          expirare_rovinieta?: string | null
          expirare_tahograf?: string | null
          id?: string
          kilometraj?: number | null
          marca?: string | null
          masa_maxima?: number | null
          model?: string | null
          note_interne?: string | null
          nr_inmatriculare?: string
          observatii?: string | null
          serie_sasiu?: string | null
          statie_id?: string
          tip_proprietar?: string | null
          tip_vehicul?: string | null
          updated_at?: string
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicule_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicule_statie_id_fkey"
            columns: ["statie_id"]
            isOneToOne: false
            referencedRelation: "statii"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adauga_credit_sms_achizitie: {
        Args: {
          p_cantitate: number
          p_payment_intent?: string
          p_pret_total: number
          p_profile_id: string
          p_session_id: string
        }
        Returns: boolean
      }
      creeaza_programare_online: {
        Args: {
          p_statie_id: string
          p_data: string
          p_ora: string
          p_ora_sfarsit: string
          p_nume: string
          p_prenume: string
          p_telefon: string
          p_email: string | null
          p_nr_inmatriculare: string
          p_marca: string | null
          p_observatii: string | null
          p_sms_optin: boolean
        }
        Returns: Json
      }
      programeaza_crm: {
        Args: {
          p_statie_id: string
          p_client_id: string
          p_vehicul_id: string
          p_data: string
          p_ora: string
          p_ora_sfarsit: string
          p_tip_serviciu: string
          p_pret: number | null
          p_observatii: string | null
          p_angajat_id: string | null
          p_forteaza?: boolean
        }
        Returns: Json
      }
      reprogrameaza_crm: {
        Args: {
          p_programare_id: string
          p_data: string
          p_ora: string
          p_ora_sfarsit: string
          p_forteaza?: boolean
        }
        Returns: Json
      }
      reseteaza_remindere_programare: {
        Args: { p_programare_id: string; p_detaseaza_trimise: boolean }
        Returns: undefined
      }
      statistici_vehicule: {
        Args: { p_statie_id: string }
        Returns: Json
      }
      lista_clienti: {
        Args: { p_statie_id: string }
        Returns: {
          id: string
          statie_id: string
          nume: string
          prenume: string | null
          telefon: string
          email: string | null
          sms_optin: boolean
          created_at: string
          nr_vehicule: number
          nr_programari: number
          ultima_programare: string | null
          total_cheltuit: number
        }[]
      }
      lista_clienti_pagina: {
        Args: {
          p_statie_id: string
          p_cautare?: string | null
          p_sortare?: string
          p_crescator?: boolean
          p_limita?: number
          p_deplasare?: number
        }
        Returns: {
          id: string
          statie_id: string
          nume: string
          prenume: string | null
          telefon: string
          email: string | null
          sms_optin: boolean
          created_at: string
          nr_vehicule: number
          nr_programari: number
          ultima_programare: string | null
          total_cheltuit: number
          total: number
        }[]
      }
      statistici_clienti: {
        Args: { p_statie_id: string }
        Returns: Json
      }
      consuma_limita: {
        Args: { p_cheie: string; p_fereastra_secunde: number; p_maxim: number }
        Returns: boolean
      }
      consuma_credit_sms: {
        Args: { p_count?: number; p_profile_id: string }
        Returns: number
      }
      genereaza_remindere_zilnice: {
        Args: { p_statie_id?: string }
        Returns: Json
      }
      remindere_de_trimis: {
        Args: { p_limita_statie: number; p_limita_totala: number }
        Returns: { id: string }[]
      }
      stare_acces: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      expira_planuri_oferite: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          pana_la: string
          plan_vechi: string
          profile_id: string
        }[]
      }
      get_sms_quota: {
        Args: { p_profile_id: string }
        Returns: {
          limita: number
          ramase: number
          trimise: number
        }[]
      }
      increment_sms_quota: {
        Args: { p_count?: number; p_profile_id: string }
        Returns: undefined
      }
      restituie_credit_sms: {
        Args: { p_count?: number; p_profile_id: string }
        Returns: number
      }
      rezerva_incarcare_poze: {
        Args: { p_max_octeti: number; p_octeti: number; p_owner_id: string }
        Returns: boolean
      }
      unaccent: { Args: { "": string }; Returns: string }
      user_owns_statie: { Args: { p_statie_id: string }; Returns: boolean }
    }
    Enums: {
      canal_comunicare: "sms" | "email"
      canal_contact_crm:
        | "telefon"
        | "email"
        | "whatsapp"
        | "vizita"
        | "sms"
        | "apel"
      directie_mesaj: "trimis" | "primit"
      rezultat_itp: "admis" | "respins" | "readmis"
      status_crm:
        | "necontactat"
        | "contactat"
        | "interesat"
        | "client"
        | "refuzat"
        | "foloseste_alt_soft"
        | "are_soft_custom"
      status_mesaj: "pending" | "trimis" | "livrat" | "eroare"
      status_programare:
        | "programat"
        | "in_lucru"
        | "finalizat"
        | "anulat"
        | "neprezent"
      tip_reminder:
        | "30_zile"
        | "15_zile"
        | "7_zile"
        | "3_zile"
        | "1_zi"
        | "expirat"
        | "confirmare_programare"
        | "ziua_programarii"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

// ── Convenience type aliases ─────────────────────────────────────
export type StatieExtinsa = Tables<"statii">
export type SetariStatie = Tables<"setari_statie">
export type Profile = Tables<"profiles">
export type Statie = Tables<"statii">

export const Constants = {
  public: {
    Enums: {
      canal_comunicare: ["sms", "email"],
      canal_contact_crm: ["telefon", "email", "whatsapp", "vizita", "sms", "apel"],
      directie_mesaj: ["trimis", "primit"],
      rezultat_itp: ["admis", "respins", "readmis"],
      status_crm: [
        "necontactat",
        "contactat",
        "interesat",
        "client",
        "refuzat",
        "foloseste_alt_soft",
        "are_soft_custom",
      ],
      status_mesaj: ["pending", "trimis", "livrat", "eroare"],
      status_programare: [
        "programat",
        "in_lucru",
        "finalizat",
        "anulat",
        "neprezent",
      ],
      tip_reminder: [
        "30_zile",
        "15_zile",
        "3_zile",
        "7_zile",
        "1_zi",
        "expirat",
        "confirmare_programare",
        "ziua_programarii",
      ],
    },
  },
} as const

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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      appointments: {
        Row: {
          arrival_state: string | null
          asistio: boolean
          cortesia: boolean
          created_at: string
          created_by: string | null
          date: string
          doctor_id: string | null
          es_sobreturno: boolean
          id: string
          image_urls: string[] | null
          images: Json | null
          observations: string | null
          patient_id: string
          rejoined_at: string | null
          report: string | null
          reported_by: string | null
          sobreturno_acordado_con: string | null
          status: string
          study_type: string
          time: string
          was_bypassed: boolean
        }
        ComputedFields: never
        Insert: {
          arrival_state?: string | null
          asistio?: boolean
          cortesia?: boolean
          created_at?: string
          created_by?: string | null
          date: string
          doctor_id?: string | null
          es_sobreturno?: boolean
          id?: string
          image_urls?: string[] | null
          images?: Json | null
          observations?: string | null
          patient_id: string
          rejoined_at?: string | null
          report?: string | null
          reported_by?: string | null
          sobreturno_acordado_con?: string | null
          status?: string
          study_type?: string
          time: string
          was_bypassed?: boolean
        }
        Update: {
          arrival_state?: string | null
          asistio?: boolean
          cortesia?: boolean
          created_at?: string
          created_by?: string | null
          date?: string
          doctor_id?: string | null
          es_sobreturno?: boolean
          id?: string
          image_urls?: string[] | null
          images?: Json | null
          observations?: string | null
          patient_id?: string
          rejoined_at?: string | null
          report?: string | null
          reported_by?: string | null
          sobreturno_acordado_con?: string | null
          status?: string
          study_type?: string
          time?: string
          was_bypassed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: string
          patient_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: string
          patient_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: string
          patient_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      blocked_dates: {
        Row: {
          created_at: string
          created_by: string
          date: string
          id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          date: string
          id?: string
          reason?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          date?: string
          id?: string
          reason?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          author_name: string
          content: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author_name: string
          content: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          author_name?: string
          content?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      clinic_notes: {
        Row: {
          author_name: string
          completed: boolean
          content: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author_name: string
          completed?: boolean
          content: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          author_name?: string
          completed?: boolean
          content?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      doctor_schedule_exceptions: {
        Row: {
          created_at: string
          created_by: string | null
          date_from: string
          date_to: string
          doctor_id: string
          end_time: string | null
          id: string
          kind: string
          reason: string | null
          start_time: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_from: string
          date_to: string
          doctor_id: string
          end_time?: string | null
          id?: string
          kind: string
          reason?: string | null
          start_time?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_from?: string
          date_to?: string
          doctor_id?: string
          end_time?: string | null
          id?: string
          kind?: string
          reason?: string | null
          start_time?: string | null
        }
        Relationships: []
      }
      doctor_schedules: {
        Row: {
          active: boolean
          created_at: string
          day_of_week: number
          doctor_id: string
          end_time: string
          id: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          day_of_week: number
          doctor_id: string
          end_time: string
          id?: string
          start_time: string
        }
        Update: {
          active?: boolean
          created_at?: string
          day_of_week?: number
          doctor_id?: string
          end_time?: string
          id?: string
          start_time?: string
        }
        Relationships: []
      }
      doctor_settings: {
        Row: {
          default_templates: NonNullable<Json>
          report_style: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          default_templates?: NonNullable<Json>
          report_style?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          default_templates?: NonNullable<Json>
          report_style?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      doctor_templates: {
        Row: {
          content: string
          created_at: string
          id: string
          name: string
          study_type: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          name: string
          study_type?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          name?: string
          study_type?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      estudios_previos: {
        Row: {
          archivo_hash: string | null
          archivo_nombre: string
          archivo_path: string
          created_at: string
          created_by: string | null
          dni_detectado: string | null
          estado: string
          fecha: string | null
          id: string
          mime: string | null
          nombre_detectado: string | null
          notas: string | null
          origen: string
          patient_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          archivo_hash?: string | null
          archivo_nombre: string
          archivo_path: string
          created_at?: string
          created_by?: string | null
          dni_detectado?: string | null
          estado?: string
          fecha?: string | null
          id?: string
          mime?: string | null
          nombre_detectado?: string | null
          notas?: string | null
          origen?: string
          patient_id?: string | null
          tipo: string
        }
        Update: {
          archivo_hash?: string | null
          archivo_nombre?: string
          archivo_path?: string
          created_at?: string
          created_by?: string | null
          dni_detectado?: string | null
          estado?: string
          fecha?: string | null
          id?: string
          mime?: string | null
          nombre_detectado?: string | null
          notas?: string | null
          origen?: string
          patient_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "estudios_previos_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          age: number
          apellido: string | null
          cortesia: boolean
          created_at: string
          created_by: string | null
          dni: string | null
          dni_materno: boolean
          dni_tipo: string
          fecha_nacimiento: string | null
          id: string
          name: string
          nombres: string | null
          obra_social: string | null
          phone: string
        }
        ComputedFields: never
        Insert: {
          age: number
          apellido?: string | null
          cortesia?: boolean
          created_at?: string
          created_by?: string | null
          dni?: string | null
          dni_materno?: boolean
          dni_tipo?: string
          fecha_nacimiento?: string | null
          id?: string
          name: string
          nombres?: string | null
          obra_social?: string | null
          phone: string
        }
        Update: {
          age?: number
          apellido?: string | null
          cortesia?: boolean
          created_at?: string
          created_by?: string | null
          dni?: string | null
          dni_materno?: boolean
          dni_tipo?: string
          fecha_nacimiento?: string | null
          id?: string
          name?: string
          nombres?: string | null
          obra_social?: string | null
          phone?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_admin: boolean
          license_numbers: string | null
          signature_text: string | null
          slot_interval: number
          specialty: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          is_admin?: boolean
          license_numbers?: string | null
          signature_text?: string | null
          slot_interval?: number
          specialty?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_admin?: boolean
          license_numbers?: string | null
          signature_text?: string | null
          slot_interval?: number
          specialty?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      report_versions: {
        Row: {
          appointment_id: string
          created_at: string
          id: string
          report: string
          saved_by: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          id?: string
          report: string
          saved_by?: string | null
        }
        Update: {
          appointment_id?: string
          created_at?: string
          id?: string
          report?: string
          saved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_versions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      resend_log: {
        Row: {
          appointment_id: string
          marked_at: string
          marked_by: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          marked_at?: string
          marked_by?: string | null
        }
        Update: {
          appointment_id?: string
          marked_at?: string
          marked_by?: string | null
        }
        Relationships: []
      }
      tmp_signed_url_migration: {
        Row: {
          id: string
          urls: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id: string
          urls: NonNullable<Json>
        }
        Update: {
          id?: string
          urls?: NonNullable<Json>
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      appt_slots_needed: { Args: { _study: string }; Returns: number }
      appt_time: { Args: { t: string }; Returns: string }
      doctor_works_at: {
        Args: { _date: string; _doctor: string; _time: string }
        Returns: boolean
      }
      find_patient_ids_by_dni: {
        Args: { _dni: string }
        Returns: {
          id: string
        }[]
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      purge_old_communication_records: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
    }
    Enums: {
      app_role: "doctor" | "secretary" | "viewer"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["doctor", "secretary", "viewer"],
    },
  },
} as const

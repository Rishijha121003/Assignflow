export interface NotificationPreferences {
  in_app_enabled: boolean;
  email_enabled: boolean;
  email_on_grade_released: boolean;
  email_on_deadline: boolean;
  email_on_reevaluation: boolean;
}

export type NotificationPreferencesUpdate = Partial<NotificationPreferences>;


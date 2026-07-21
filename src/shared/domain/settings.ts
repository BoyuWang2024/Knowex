export type AppLanguage = 'zh-CN' | 'en-US'

export interface AISettingsPublic {
  configured: boolean
  baseUrl: string
  model: string
}

export interface ZoteroWebSettingsPublic {
  configured: boolean
  userId: string
}

export interface OnboardingStatus {
  completed: boolean
}

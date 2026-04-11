export interface AuthUser {
  id?: number
  institution_id?: number
  username?: string
  email?: string
  user_type?: string
  is_active?: boolean
  institution_name?: string
  institution_code?: string
  email_verified_at?: string | null
  profile_picture_url?: string | null
  institution_logo?: string | null
  [key: string]: unknown
}

export interface LoginResponseData {
  access_token: string
  token_type: string
  expires_in: number
  user: AuthUser
}

export interface LoginResponse {
  message?: string
  data?: LoginResponseData
}

export interface LoginPayload {
  email: string
  password: string
}

import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UserDto,
} from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function loginRequest(input: LoginInput) {
  return apiRequest<{ user: UserDto }>("/auth/login", { method: "POST", body: input });
}

export function registerRequest(input: RegisterInput) {
  return apiRequest<{ message: string }>("/auth/register", { method: "POST", body: input });
}

export function forgotPasswordRequest(input: ForgotPasswordInput) {
  return apiRequest<{ message: string }>("/auth/forgot-password", {
    method: "POST",
    body: input,
  });
}

export function resetPasswordRequest(input: ResetPasswordInput) {
  return apiRequest<{ message: string }>("/auth/reset-password", {
    method: "POST",
    body: input,
  });
}

export function changePasswordRequest(input: ChangePasswordInput) {
  return apiRequest<{ message: string }>("/auth/change-password", {
    method: "POST",
    body: input,
  });
}

export function updateProfileRequest(input: { fullName: string }) {
  return apiRequest<{ user: UserDto }>("/users/me", { method: "PATCH", body: input });
}

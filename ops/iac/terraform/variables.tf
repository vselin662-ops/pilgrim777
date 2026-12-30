variable "domain" {
  description = "Primary HTTPS domain for the Piligrim relay and APK distribution."
  type        = string
  default     = "selin777ru.duckdns.org"
}

variable "vps_host" {
  description = "Public IPv4 or hostname of the Piligrim VPS."
  type        = string
}

variable "admin_ssh_cidr" {
  description = "CIDR allowed to access SSH port 22 (restrict to your static IP/VPN when possible)."
  type        = string
  default     = "0.0.0.0/0"
}

variable "vps_monthly_budget_usd" {
  description = "Target monthly VPS spending cap for FinOps alerts."
  type        = number
  default     = 15
}

variable "daily_ai_budget_calls" {
  description = "Daily server-side AI request cap."
  type        = number
  default     = 500
}

variable "daily_gpu_budget_calls" {
  description = "Daily virtual GPU render cap."
  type        = number
  default     = 50
}

variable "gpu_idle_shutdown_min" {
  description = "Auto-stop threshold (minutes) for rented GPU workers."
  type        = number
  default     = 15
}

terraform {
  required_version = ">= 1.5.0"
}

# Declarative IaC blueprint for Piligrim VPS edge firewall and deployment metadata.
# Provider-neutral local spec; attach your cloud provider resource blocks when provisioning new nodes.

locals {
  firewall_rules = [
    { name = "ssh", protocol = "tcp", port = 22, source = var.admin_ssh_cidr },
    { name = "http-acme", protocol = "tcp", port = 80, source = "0.0.0.0/0" },
    { name = "https-relay", protocol = "tcp", port = 443, source = "0.0.0.0/0" },
    { name = "sln2-tunnel", protocol = "udp", port = 443, source = "0.0.0.0/0" },
    { name = "sln3-udp", protocol = "udp", port = 9443, source = "0.0.0.0/0" },
    { name = "sln3-tcp", protocol = "tcp", port = 8444, source = "0.0.0.0/0" },
  ]

  finops_limits = {
    monthly_budget_usd     = var.vps_monthly_budget_usd
    daily_ai_budget_calls  = var.daily_ai_budget_calls
    daily_gpu_budget_calls = var.daily_gpu_budget_calls
    gpu_idle_shutdown_min  = var.gpu_idle_shutdown_min
  }
}

output "domain" {
  value = var.domain
}

output "firewall_rules" {
  value = local.firewall_rules
}

output "finops_limits" {
  value = local.finops_limits
}

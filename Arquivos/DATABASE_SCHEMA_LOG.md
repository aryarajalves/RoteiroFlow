# Log de Alterações de Schema do Banco de Dados

| Data | Tabela | Colunas / Índices | Script rastreável |
| --- | --- | --- | --- |
| 2026-12-25 | `scripts` | `id`, `title`, `body`, `original_body`, `status`, `is_urgent`, `publish_date`, `feedback_note`, `last_edited_by`, `created_at`, `updated_at`, `approved_at` + índices (`status`, `is_urgent`, `publish_date`, `created_at`) | `backend/scripts/2026_12_25_init_schema.py` |
| 2026-12-25 | `script_images` | `id`, `script_id` (FK), `stored_filename`, `original_name`, `content_type`, `size_bytes`, `created_at` + índice (`script_id`) | `backend/scripts/2026_12_25_init_schema.py` |
| 2026-12-25 | `script_versions` | `id`, `script_id` (FK), `version_number`, `author_role`, `title`, `body`, `summary`, `created_at` + índice (`script_id`, `version_number`) | `backend/scripts/2026_12_25_init_schema.py` |
| 2026-12-25 | `webhook_settings` | `id`, `name`, `webhook_url`, `secret_token`, `is_enabled`, `updated_at` | `backend/scripts/2026_12_25_init_schema.py` |
| 2026-12-25 | `webhook_logs` | `id`, `script_id` (FK nullable), `event_type`, `target_url`, `request_payload`, `response_status`, `response_body`, `success`, `error_message`, `created_at` + índices (`script_id`, `created_at`, `success`) | `backend/scripts/2026_12_25_init_schema.py` |
| 2026-12-25 | `scripts` | `published_at` (`TIMESTAMP`/`DATETIME`, nullable) | `backend/scripts/2026_12_25_add_published_at.py` |
| 2026-12-25 | `users` | `id`, `name`, `email` (unique + índice), `password_hash`, `role`, `is_active`, `created_at`, `updated_at` | `backend/scripts/2026_12_25_add_users_auth.py` |
| 2026-12-25 | `webhook_settings` | `enabled_events` (`TEXT`, JSON array de eventos ativos) | `backend/scripts/2026_12_25_add_webhook_enabled_events.py` |
| 2026-12-25 | `users` | `whatsapp` (`VARCHAR(30)`, nullable) | `backend/scripts/2026_12_25_add_user_whatsapp.py` |
| 2026-12-25 | `password_reset_tokens` | `id`, `user_id` (FK), `token_hash` (unique + índice), `expires_at`, `used_at`, `created_at` | `backend/scripts/2026_12_25_add_password_reset_tokens.py` |
| 2026-12-25 | `mcp_tokens` | `id`, `name`, `token_prefix`, `token_hash` (unique + índice), `scopes`, `expires_at`, `last_used_at`, `is_active`, `created_by`, `created_at` | `backend/scripts/2026_12_25_add_mcp_tokens.py` |

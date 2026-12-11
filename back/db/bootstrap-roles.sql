-- Bootstrap de papéis do PostgreSQL (AD-5).
-- Executado por superusuário (local via docker compose, CI, ou humano no Railway)
-- separadamente das migrations, pois pg_dump não inclui papéis.
--
-- Senhas são sempre passadas como variáveis do psql (-v), nunca gravadas em arquivo:
-- Não use -a, -e, --echo-all ou --echo-queries: essas opções expõem as senhas.
--   psql "$DATABASE_URL_ADMIN" -X -v ON_ERROR_STOP=1 \
--     -v crm_migrator_password="$CRM_MIGRATOR_PASSWORD" \
--     -v crm_app_password="$CRM_APP_PASSWORD" \
--     -v crm_ops_password="$CRM_OPS_PASSWORD" \
--     -v crm_backup_password="$CRM_BACKUP_PASSWORD" \
--     -f back/db/bootstrap-roles.sql

\if :{?crm_migrator_password}
\else
DO $$ BEGIN RAISE EXCEPTION 'CRM_BOOTSTRAP_MISSING_VAR: informe -v crm_migrator_password=...'; END $$;
\endif

\if :{?crm_app_password}
\else
DO $$ BEGIN RAISE EXCEPTION 'CRM_BOOTSTRAP_MISSING_VAR: informe -v crm_app_password=...'; END $$;
\endif

\if :{?crm_ops_password}
\else
DO $$ BEGIN RAISE EXCEPTION 'CRM_BOOTSTRAP_MISSING_VAR: informe -v crm_ops_password=...'; END $$;
\endif

\if :{?crm_backup_password}
\else
DO $$ BEGIN RAISE EXCEPTION 'CRM_BOOTSTRAP_MISSING_VAR: informe -v crm_backup_password=...'; END $$;
\endif

BEGIN;
-- Suprime logs de comandos, erros e duração só nesta transação com credenciais.
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
SET LOCAL log_min_duration_statement = -1;
SET LOCAL log_min_duration_sample = -1;
SET LOCAL log_transaction_sample_rate = 0;

SELECT
    set_config('crm_bootstrap.crm_migrator_password', :'crm_migrator_password', true) AS migrator,
    set_config('crm_bootstrap.crm_app_password', :'crm_app_password', true) AS app,
    set_config('crm_bootstrap.crm_ops_password', :'crm_ops_password', true) AS ops,
    set_config('crm_bootstrap.crm_backup_password', :'crm_backup_password', true) AS backup
\gset _crm_bootstrap_

DO $$
DECLARE
    role_spec RECORD;
    role_password TEXT;
    db_name TEXT := current_database();
BEGIN
    FOR role_spec IN
        SELECT *
        FROM (
            VALUES
                ('crm_migrator', 'NOBYPASSRLS', 'crm_bootstrap.crm_migrator_password'),
                ('crm_app', 'NOBYPASSRLS', 'crm_bootstrap.crm_app_password'),
                ('crm_ops', 'BYPASSRLS', 'crm_bootstrap.crm_ops_password'),
                ('crm_backup', 'BYPASSRLS', 'crm_bootstrap.crm_backup_password')
        ) AS specs(rolname, rls_attr, setting_key)
    LOOP
        role_password := current_setting(role_spec.setting_key, true);
        IF role_password IS NULL OR length(btrim(role_password)) = 0 THEN
            RAISE EXCEPTION 'CRM_BOOTSTRAP_EMPTY_PASSWORD: senha vazia para o papel %', role_spec.rolname;
        END IF;

        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_spec.rolname) THEN
                EXECUTE format(
                    'CREATE ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT %s PASSWORD %L',
                    role_spec.rolname,
                    role_spec.rls_attr,
                    role_password
                );
            ELSE
                EXECUTE format(
                    'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT %s PASSWORD %L',
                    role_spec.rolname,
                    role_spec.rls_attr,
                    role_password
                );
            END IF;
        EXCEPTION WHEN OTHERS OR query_canceled OR assert_failure THEN
            -- O erro original e seu CONTEXT podem conter o comando PASSWORD.
            RAISE EXCEPTION 'CRM_BOOTSTRAP_ROLE_FAILED: role=%, sqlstate=%', role_spec.rolname, SQLSTATE
                USING ERRCODE = SQLSTATE;
        END;
    END LOOP;

    -- Restringe acesso público padrão no banco atual.
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', db_name);
    EXECUTE format(
        'GRANT CONNECT ON DATABASE %I TO crm_migrator, crm_app, crm_ops, crm_backup',
        db_name
    );
    EXECUTE format('GRANT CREATE ON DATABASE %I TO crm_migrator', db_name);
END
$$;

-- crm_public (AD-12, aposentado em 13.1): o papel continua existindo sem login e sem senha, porque
-- as migrations 0032 e 0033 o citam e um banco novo precisa dele ao aplicá-las. A 0036 remove as
-- funções e os grants dele, e DROP ROLE não entra em migration, pois exige privilégio que o crm_migrator não tem.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_public') THEN
        CREATE ROLE crm_public NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    ELSE
        ALTER ROLE crm_public NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    END IF;
END
$$;

-- Schema public sob posse do crm_migrator; PUBLIC sem permissão de criação ou uso.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO crm_migrator;
GRANT USAGE ON SCHEMA public TO crm_app, crm_ops, crm_backup;

-- Schema drizzle para histórico de migrations, acessível para leitura no backup.
CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION crm_migrator;
REVOKE ALL ON SCHEMA drizzle FROM PUBLIC;
GRANT USAGE ON SCHEMA drizzle TO crm_ops, crm_backup;

-- Privilégios padrão para objetos criados por crm_migrator.
-- crm_app recebe grants explícitos e mínimos por migration.
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    REVOKE ALL ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO crm_ops;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO crm_ops;

ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    GRANT SELECT ON TABLES TO crm_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA public
    GRANT SELECT ON SEQUENCES TO crm_backup;

ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA drizzle
    REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA drizzle
    GRANT SELECT ON TABLES TO crm_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE crm_migrator IN SCHEMA drizzle
    GRANT SELECT ON SEQUENCES TO crm_backup;

COMMIT;

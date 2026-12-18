\set app_password `cat /run/costdown/app-password`
CREATE ROLE cost_down_app LOGIN PASSWORD :'app_password';
GRANT CONNECT ON DATABASE cost_down TO cost_down_app;
GRANT USAGE ON SCHEMA public TO cost_down_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cost_down_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO cost_down_app;

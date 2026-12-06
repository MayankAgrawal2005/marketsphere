-- Create isolated integration test database alongside local dev database
SELECT 'CREATE DATABASE marketsphere_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'marketsphere_test')\gexec

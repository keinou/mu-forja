-- Custom triggers for MU FORJA (schema-only, no user data)
-- Function custom.unlock_all_classes_for_new_account() is defined in custom_schema.sql.

DROP TRIGGER IF EXISTS trg_unlock_all_classes ON data."Account";
CREATE TRIGGER trg_unlock_all_classes AFTER INSERT ON data."Account" FOR EACH ROW EXECUTE FUNCTION custom.unlock_all_classes_for_new_account();

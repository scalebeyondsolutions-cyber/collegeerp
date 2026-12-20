INSERT IGNORE INTO modules (name, slug, sort_order)
VALUES ('Certificates', 'certificates', 85);

INSERT IGNORE INTO pages (module_id, name, slug, path, sort_order)
SELECT m.id, seed.name, seed.slug, CONCAT('/', seed.slug), seed.sort_order
FROM modules m
JOIN (
  SELECT 'Certificate Templates' AS name, 'certificate-templates' AS slug, 10 AS sort_order
  UNION ALL SELECT 'Bonofied Certificate', 'bonofied-certificate', 20
  UNION ALL SELECT 'Income Certificate', 'income-certificate', 30
  UNION ALL SELECT 'Transfer Certificate', 'transfer-certificate', 40
  UNION ALL SELECT 'Conduct Certificate', 'conduct-certificate', 50
) seed ON m.slug = 'certificates';

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT r.id, p.id
FROM roles r
JOIN college_modules cm ON cm.college_id = r.college_id
JOIN modules m ON m.id = cm.module_id AND m.slug = 'certificates'
JOIN pages p ON p.module_id = m.id
WHERE r.college_id IS NOT NULL AND r.name = 'Administration';

-- Businesses still on the old default colours move to the platform palette.
-- Businesses that picked their own colours keep them.
UPDATE `tenants`
SET `branding` = json_set(`branding`, '$.primaryColor', '#006AD7', '$.accentColor', '#9AD9EA')
WHERE upper(json_extract(`branding`, '$.primaryColor')) = '#7C3AED'
  AND upper(json_extract(`branding`, '$.accentColor')) = '#F472B6';

-- Whether a locale's CLDR cardinal plural rules select category. A plural form key that
-- ingest added for target locales (project_translation_keys.plural_target_only) applies
-- only where this holds. Generated from internal/i18n/pluralrules/testdata/
-- plural-category-languages.txt; a Go test there fails when the CLDR data moves.
CREATE OR REPLACE FUNCTION plural_category_used(category text, locale text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE category
        WHEN 'other' THEN true
        WHEN 'zero' THEN language = ANY (ARRAY['ar','cy','ksh','lag','lv','prg'])
        WHEN 'one' THEN language = ANY (ARRAY['af','ak','am','ar','as','ast','az','be','bem','bez','bg','bh','bn','br','brx','bs','ca','ce','chr','ckb','cs','cy','da','de','dsb','dv','ee','el','en','eo','es','et','eu','fa','ff','fi','fil','fo','fr','fur','fy','ga','gd','gl','gsw','gu','gv','ha','haw','he','hi','hr','hsb','hu','hy','io','is','it','iu','jgo','jmc','ka','kab','kk','kl','kn','ks','ksh','ku','kw','ky','lag','lb','lg','ln','lt','lv','mas','mg','mgo','mk','ml','mn','mr','mt','nah','nb','nd','ne','nl','nn','no','nr','nso','ny','om','or','os','pa','pap','pl','prg','ps','pt','rm','ro','ru','saq','sd','se','seh','shi','si','sk','sl','sma','smi','smj','smn','sms','sn','so','sq','sr','ss','st','sv','sw','ta','te','teo','ti','tk','tl','tn','tr','ts','tzm','ug','uk','ur','uz','ve','vo','vun','wa','wae','xh','xog','yi','zu'])
        WHEN 'two' THEN language = ANY (ARRAY['ar','br','cy','dsb','ga','gd','gv','he','hsb','iu','kw','se','sl','sma','smi','smj','smn','sms'])
        WHEN 'few' THEN language = ANY (ARRAY['ar','be','br','bs','cs','cy','dsb','ga','gd','gv','hr','hsb','lt','mt','pl','ro','ru','shi','sk','sl','sr','uk'])
        WHEN 'many' THEN language = ANY (ARRAY['ar','be','br','cs','cy','ga','gv','he','lt','mt','pl','ru','sk','uk'])
        ELSE false
    END
    FROM (SELECT lower(split_part(replace(coalesce(locale, ''), '_', '-'), '-', 1)) AS language) AS parsed
$$;

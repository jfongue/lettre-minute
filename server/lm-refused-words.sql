-- The words the moderation refused that players keep proposing, over thirty
-- days. Three players at least: a word one person typed could name someone.
set default_transaction_read_only = on;
set statement_timeout = '60s';
-- What the player reads, from src/domain/catalogue.ts: the ids mislead, since
-- `animaux` is « Mammifères » and rightly refuses a snake. An id missing here
-- shows as it is.
with labels (id, label) as (values
  ('pays', 'Pays'),
  ('animaux', 'Mammifères'),
  ('couleurs', 'Couleurs'),
  ('fruits-legumes', 'Fruits et légumes'),
  ('metiers', 'Métiers'),
  ('sports', 'Sports'),
  ('corps-humain', 'Parties du corps'),
  ('matieres', 'Matières et éléments'),
  ('capitales', 'Grandes villes'),
  ('marques', 'Marques'),
  ('prenoms', 'Prénoms'),
  ('objets', 'Petit objet'),
  ('plantes', 'Plantes'),
  ('oiseaux-reptiles', 'Oiseaux et reptiles'),
  ('animaux-marins', 'Animaux marins'),
  ('vetements', 'Vêtements et accessoires'),
  ('locomotion', 'Moyens de locomotion'),
  ('ingredients', 'Ingrédients'),
  ('lieux', 'Lieux et bâtiments'),
  ('meubles', 'Meubles et gros objets'),
  ('electronique', 'Appareils électroniques'),
  ('geographie', 'Fleuves, mers et montagnes'),
  ('films', 'Films et séries'),
  ('plats', 'Plats et boissons'),
  ('musique', 'Musique'),
  ('langues', 'Langues et nationalités')
)
select coalesce(jsonb_agg(jsonb_build_object('langue', lang, 'categorie', coalesce(label, category), 'mot', word, 'joueurs', players)
                          order by players desc, lang, category, word), '[]'::jsonb)
  from (
    select case when category_id like '%:%' then split_part(category_id, ':', 1) else 'fr' end as lang,
           regexp_replace(category_id, '^[a-z]{2}:', '') as category,
           min(display) as word, count(distinct player_id) as players
      from public.word_submissions
     where status = 'rejected' and created_at > now() - interval '30 days'
     group by category_id, word
    having count(distinct player_id) >= 3
     order by players desc, category_id, word
     limit 50
  ) refused
  left join labels on labels.id = refused.category;

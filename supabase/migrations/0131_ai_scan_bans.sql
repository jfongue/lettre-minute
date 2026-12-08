-- Un relevé par IA des dictionnaires français (2 décembre 2026) : des mots
-- que l'import du Wiktionnaire a pris dans une catégorie thématique sans en
-- être — « sapin » parmi les couleurs, « genêt » parmi les légumes —, et trois
-- termes injurieux. Aucun n'avait été proposé par un joueur ni accepté par un
-- modérateur.
--
-- Chacun entre dans la file comme si le super modérateur Demontoon l'avait
-- signalé depuis le tableau des mots (`propose_ban`) : la revue attend l'avis
-- des autres (`waiting`), et sa voix « correct » porte la raison que la file
-- montre aux modérateurs (`reasons`). Rien n'est retiré d'office ; un retrait
-- accepté sort au prochain `ban:sync`.
--
-- `origin` dit d'où vient une revue ; on retrouve le sort de ce relevé par
--   select status, count(*) from word_reviews where origin = 'ai-scan' group by 1;

alter table public.word_reviews add column origin text;

do $$
declare
  v_moderator uuid;
  v_review uuid;
begin
  -- Par son compte de super modérateur, jamais par un nom qu'un autre porterait.
  select m.id into v_moderator
  from public.moderators m
  join public.profiles p on p.id = m.id
  where m.super and lower(p.display_name) = 'demontoon';
  -- Une base sans ce compte (celle des tests) n'a rien à signaler.
  if v_moderator is null then
    return;
  end if;

  create temporary table ai_scan (category_id text, word text, display text, reason text) on commit drop;
  insert into ai_scan values
  ('couleurs', 'sapin', 'sapin', 'pas vraiment une couleur'),
  ('couleurs', 'souris', 'souris', 'pas vraiment une couleur'),
  ('couleurs', 'irise', 'irisé', 'pas vraiment une couleur'),
  ('couleurs', 'quadrichromie', 'quadrichromie', 'pas vraiment une couleur'),
  ('couleurs', 'aposematisme', 'aposématisme', 'pas vraiment une couleur'),
  ('couleurs', 'bioluminescence', 'bioluminescence', 'pas vraiment une couleur'),
  ('couleurs', 'chromatophore', 'chromatophore', 'pas vraiment une couleur'),
  ('couleurs', 'chatoiement', 'chatoiement', 'pas vraiment une couleur'),
  ('couleurs', 'chatoyance', 'chatoyance', 'pas vraiment une couleur'),
  ('couleurs', 'cristal photonique', 'cristal photonique', 'pas vraiment une couleur'),
  ('couleurs', 'fluorescence', 'fluorescence', 'pas vraiment une couleur'),
  ('couleurs', 'iridescence', 'iridescence', 'pas vraiment une couleur'),
  ('couleurs', 'leucistisme', 'leucistisme', 'pas vraiment une couleur'),
  ('couleurs', 'melanisme', 'mélanisme', 'pas vraiment une couleur'),
  ('couleurs', 'melanocyte', 'mélanocyte', 'pas vraiment une couleur'),
  ('couleurs', 'mimetisme', 'mimétisme', 'pas vraiment une couleur'),
  ('couleurs', 'nuage iridescent', 'nuage iridescent', 'pas vraiment une couleur'),
  ('couleurs', 'proteine fluorescente verte', 'Protéine fluorescente verte', 'pas vraiment une couleur'),
  ('couleurs', 'gene dun', 'gène dun', 'pas vraiment une couleur'),
  ('couleurs', 'gene champagne', 'Gène champagne', 'pas vraiment une couleur'),
  ('couleurs', 'gene rouan du cheval', 'Gène rouan du cheval', 'pas vraiment une couleur'),
  ('couleurs', 'couleur', 'couleur', 'pas vraiment une couleur'),
  ('couleurs', 'couleur chaude', 'couleur chaude', 'pas vraiment une couleur'),
  ('couleurs', 'couleur froide', 'couleur froide', 'pas vraiment une couleur'),
  ('couleurs', 'couleur primaire', 'couleur primaire', 'pas vraiment une couleur'),
  ('couleurs', 'couleur secondaire', 'couleur secondaire', 'pas vraiment une couleur'),
  ('couleurs', 'couleur tertiaire', 'couleur tertiaire', 'pas vraiment une couleur'),
  ('couleurs', 'couleur complementaire', 'couleur complémentaire', 'pas vraiment une couleur'),
  ('couleurs', 'couleur pure', 'couleur pure', 'pas vraiment une couleur'),
  ('couleurs', 'couleur spectrale', 'couleur spectrale', 'pas vraiment une couleur'),
  ('couleurs', 'couleur structurale', 'couleur structurale', 'pas vraiment une couleur'),
  ('couleurs', 'couleur impossible', 'couleur impossible', 'pas vraiment une couleur'),
  ('couleurs', 'couleur liturgique', 'couleur liturgique', 'pas vraiment une couleur'),
  ('couleurs', 'couleur politique', 'couleur politique', 'pas vraiment une couleur'),
  ('couleurs', 'couleur du web', 'couleur du Web', 'pas vraiment une couleur'),
  ('couleurs', 'couleur de l eau', 'couleur de l''eau', 'pas vraiment une couleur'),
  ('couleurs', 'couleur de l infini', 'couleur de l’infini', 'pas vraiment une couleur'),
  ('couleurs', 'couleur de la peau humaine', 'couleur de la peau humaine', 'pas vraiment une couleur'),
  ('couleurs', 'couleur des cheveux', 'couleur des cheveux', 'pas vraiment une couleur'),
  ('couleurs', 'couleurs nationales', 'Couleurs nationales', 'pas vraiment une couleur'),
  ('couleurs', 'coloration animale', 'coloration animale', 'pas vraiment une couleur'),
  ('couleurs', 'vision des couleurs', 'vision des couleurs', 'pas vraiment une couleur'),
  ('couleurs', 'natural color system', 'Natural Color System', 'pas vraiment une couleur'),
  ('couleurs', 'nuancier de munsell', 'Nuancier de Munsell', 'pas vraiment une couleur'),
  ('couleurs', 'niveau de gris', 'niveau de gris', 'pas vraiment une couleur'),
  ('couleurs', 'nuance', 'nuance', 'pas vraiment une couleur'),
  ('couleurs', 'monochromie', 'monochromie', 'pas vraiment une couleur'),
  ('couleurs', 'quadrichromique', 'quadrichromique', 'pas vraiment une couleur'),
  ('couleurs', 'blancheur', 'blancheur', 'pas vraiment une couleur'),
  ('couleurs', 'trait', 'trait', 'pas vraiment une couleur'),
  ('couleurs', 'teint', 'teint', 'pas vraiment une couleur'),
  ('couleurs', 'teint olive', 'teint olive', 'pas vraiment une couleur'),
  ('couleurs', 'peau blanche', 'peau blanche', 'pas vraiment une couleur'),
  ('couleurs', 'peau noire', 'peau noire', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux auburn', 'cheveux auburn', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux blancs', 'cheveux blancs', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux blonds', 'cheveux blonds', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux bruns', 'cheveux bruns', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux gris', 'cheveux gris', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux noirs', 'cheveux noirs', 'pas vraiment une couleur'),
  ('couleurs', 'cheveux roux', 'cheveux roux', 'pas vraiment une couleur'),
  ('couleurs', 'fourrure', 'fourrure', 'pas vraiment une couleur'),
  ('couleurs', 'robe', 'robe', 'pas vraiment une couleur'),
  ('couleurs', 'robe de cheval', 'robe de cheval', 'pas vraiment une couleur'),
  ('couleurs', 'robe de chien', 'robe de chien', 'pas vraiment une couleur'),
  ('couleurs', 'robe blanche du cheval', 'robe blanche du cheval', 'pas vraiment une couleur'),
  ('couleurs', 'robe tachetee du cheval', 'Robe tachetée du cheval', 'pas vraiment une couleur'),
  ('couleurs', 'arc en ciel', 'arc-en-ciel', 'pas vraiment une couleur'),
  ('couleurs', 'arc en celeste', 'arc-en-céleste', 'pas vraiment une couleur'),
  ('couleurs', 'negre', 'nègre', 'injurieux'),
  ('metiers', 'negre', 'nègre', 'injurieux'),
  ('metiers', 'boutage', 'boutage', 'pas vraiment un métier'),
  ('animaux-marins', 'negre', 'négresse', 'injurieux'),
  ('vetements', 'salope', 'salope', 'injurieux'),
  ('locomotion', 'phase', 'phase', 'pas vraiment un véhicule'),
  ('locomotion', 'vespasienne', 'vespasienne', 'pas vraiment un véhicule'),
  ('fruits-legumes', 'sala', 'sala', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'aliments en saumure', 'aliments en saumure', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'drupe', 'drupe', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'caryopse', 'caryopse', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'follicule', 'follicule', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'capsule', 'capsule', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'fabacee', 'fabacée', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'fabacees', 'Fabacées', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'cucurbitacee', 'cucurbitacée', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'crucifere', 'crucifère', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'crotalaire', 'crotalaire', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'ajonc de provence', 'ajonc de Provence', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'albizzia', 'albizzia', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'faux acacia', 'faux-acacia', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'flamboyant', 'flamboyant', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'copayer', 'copayer', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baguenaudier', 'baguenaudier', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baguenaudier arborescent', 'baguenaudier arborescent', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'arbre a vessies', 'arbre à vessies', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'arbre aux vessies', 'arbre aux vessies', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'galega', 'Galega', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'galinsoga', 'galinsoga', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'anthyllide', 'anthyllide', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'anthyllide a quatre feuilles', 'anthyllide à quatre feuilles', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'anthyllide barbe de jupiter', 'anthyllide barbe-de-Jupiter', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'anthyllide vulneraire', 'anthyllide vulnéraire', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baptisie', 'baptisie', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baptisie australe', 'baptisie australe', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baptisie blanche', 'baptisie blanche', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baptisie des teinturiers', 'baptisie des teinturiers', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'baptisie leucanthe', 'baptisie leucanthe', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'bugrane', 'bugrane', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'bugrane minuscule', 'bugrane minuscule', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'bugrane tres grele', 'bugrane très grêle', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'calicotome', 'calicotome', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'calicotome soyeux', 'calicotome soyeux', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'calicotome velu', 'calicotome velu', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille', 'coronille', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille a allure de jonc', 'coronille à allure de jonc', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille a tiges de jonc', 'coronille à tiges de jonc', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille de valence', 'coronille de Valence', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille des jardins', 'coronille des jardins', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille faux scorpion', 'coronille faux-scorpion', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'coronille glauque', 'coronille glauque', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'cytise', 'cytise', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'cytise a feuilles sessiles', 'cytise à feuilles sessiles', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'cytise a trois fleurs', 'cytise à trois fleurs', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet', 'genêt', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet cendre', 'genêt cendré', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet d espagne', 'genêt d’Espagne', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet de lobel', 'genêt de Lobel', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet epineux', 'genêt épineux', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet jonc', 'genêt jonc', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet poilu', 'genêt poilu', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet purgatif', 'genêt purgatif', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet scorpion', 'genêt scorpion', 'pas vraiment un fruit ni un légume'),
  ('fruits-legumes', 'genet spartier', 'genêt spartier', 'pas vraiment un fruit ni un légume'),
  ('capitales', 'nouvelle galles du sud', 'New South Wales', 'pas une ville')
;

  insert into public.word_reviews (category_id, word, display, kind, waiting, origin)
  select category_id, word, display, 'ban', true, 'ai-scan' from ai_scan
  on conflict (category_id, word) where kind = 'ban' do nothing;

  -- Un mot déjà signalé et encore en attente reçoit la voix lui aussi, comme
  -- `propose_ban` le ferait ; un mot déjà tranché reste tranché.
  for v_review in
    insert into public.moderation_votes (review_id, moderator_id, verdict, note)
    select r.id, v_moderator, 'correct', s.reason
    from ai_scan s
    join public.word_reviews r on r.category_id = s.category_id and r.word = s.word and r.kind = 'ban'
    where r.status = 'pending'
    on conflict do nothing
    returning review_id
  loop
    perform public.settle_review(v_review);
  end loop;
end;
$$;

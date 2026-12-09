-- « Ajoutés grâce à toi » compte les parties qui ont joué chaque mot entré (0149).

select tests.new_user('sp1');
select tests.new_user('sp2');
select tests.new_user('sm' || i) from generate_series(1, 2) i;
select tests.make_moderator('sm' || i) from generate_series(1, 2) i;

select tests.propose('sp1', 'animaux', 'okapi');
select tests.propose('sp1', 'animaux', 'zorille');
select tests.propose('sp1', 'pays', 'écosse');
select tests.vote('sm1', 'pays', 'écosse', 'correct');
select tests.vote('sm2', 'pays', 'écosse', 'correct');
select tests.vote('sm1', 'animaux', 'okapi', 'correct');
select tests.is(tests.vote('sm2', 'animaux', 'okapi', 'correct'), 'accepted', 'okapi enters the dictionary');

select tests.logout();

-- Deux parties jouent okapi, une autre le joue en Pays (une autre catégorie),
-- une quatrième joue zorille, toujours en attente.
with r as (
  insert into public.runs (player_id, seed, score, words, created_at)
  select tests.uid('sp2'), g, 10, 1, now() from generate_series(1, 4) g
  returning id, seed
)
insert into public.run_words (run_id, word, category_id, points)
select id, case when seed = 4 then 'zorille' else 'okapi' end, case when seed = 3 then 'pays' else 'animaux' end, 10 from r;

select tests.login('sp1');
select tests.is((select plays from public.my_submissions() where display = 'Okapi'), 2,
                'an accepted word counts the runs that played it in its category');
select tests.is((select plays from public.my_submissions() where display = 'Zorille'), 0,
                'a pending word counts nothing, even if played');

-- Une partie range le mot sous sa clé, sans accent ni ponctuation (0151).
select tests.logout();
with r as (
  insert into public.runs (player_id, seed, score, words, created_at)
  select tests.uid('sp2'), 10 + g, 10, 1, now() from generate_series(1, 3) g
  returning id
)
insert into public.run_words (run_id, word, category_id, points) select id, 'ecosse', 'pays', 10 from r;
select tests.login('sp1');
select tests.is((select plays from public.my_submissions() where display = 'Écosse'), 3,
                'an accented word counts the runs that played its key');
select tests.is(public.word_key('de:Groß-Britannien'), 'de:gross britannien', 'the key keeps the language and spells out ß');
select tests.is(public.word_key('C&A'), 'c a', 'punctuation becomes a space');
select tests.is(public.word_key('Ørsted'), 'orsted', 'barred letters are spelled out');

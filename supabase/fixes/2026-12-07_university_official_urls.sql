-- Official website links that did not open (checked 2026-12-07).
-- Each new address was opened and its page title names the same university:
--   15 UPA   upa.edu.lb  (no DNS)      → ua.edu.lb      "Home | Antonine University"
--   23 HFU   hfu.edu.lb  (no DNS)      → usf.edu.lb     "USF - Université Sainte Famille Batroun"
--   26 MUC   mucb.edu.lb (no DNS)      → mub.edu.lb     "Home | Makassed University of Beirut"
--   32 GLOBAL global.edu.lb (no DNS)   → gu.edu.lb      "Global University — Quality Education Within Reach"
--   35 SAL   sal.edu.lb  (no DNS)      → usal.edu.lb    "University of Sciences and Arts in Lebanon - USAL"
--   36 ISAE  isae.edu.lb (no answer)   → cnam-liban.fr  "Formations supérieures professionnelles à l'ISSAE-Cnam au Liban"
-- Production data: run only after approval. Safe to run twice.
update public.universities set url = 'https://ua.edu.lb'           where id = 15 and short = 'UPA';
update public.universities set url = 'https://www.usf.edu.lb'      where id = 23 and short = 'HFU';
update public.universities set url = 'https://mub.edu.lb'          where id = 26 and short = 'MUC';
update public.universities set url = 'https://www.gu.edu.lb'       where id = 32 and short = 'GLOBAL';
update public.universities set url = 'https://usal.edu.lb'         where id = 35 and short = 'SAL';
update public.universities set url = 'https://www.cnam-liban.fr'   where id = 36 and short = 'ISAE';

select id, short, name, url from public.universities where id in (15, 23, 26, 32, 35, 36) order by id;

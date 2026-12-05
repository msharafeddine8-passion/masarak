-- Verified admissions deadlines (Fall 2027 intake) and currently open scholarships.
-- Every value below was read on the institution's / provider's own official page on 2026-12-05.
-- Sources and the list of what could NOT be verified: supabase/seed/VERIFIED_DATA_SOURCES.md
-- Idempotent: safe to re-run.

-- 1. Columns ---------------------------------------------------------------
-- application_deadline_fall, application_open_date (text) and last_verified_at (timestamptz)
-- already exist (20260611_content_depth.sql). Only the two new ones are added here.
alter table public.universities add column if not exists admissions_url  text;
alter table public.universities add column if not exists deadline_source text;

-- 2. Universities: Fall 2027 undergraduate deadlines -----------------------
-- Where several rounds exist, application_deadline_fall holds the last regular
-- round that is still open; earlier rounds are listed in the sources file.

-- AUB: Regular Freshman Admissions to Fall 2027-28
update public.universities set
  application_deadline_fall = '20 ديسمبر 2026',
  application_open_date     = '1 نوفمبر 2026',
  admissions_url  = 'https://www.aub.edu.lb/admissions/Sophomore-freshmen/Pages/Apply-Freshmen.aspx',
  deadline_source = 'https://www.aub.edu.lb/admissions/Pages/Deadlines.aspx',
  last_verified_at = now()
where id = 1;

-- LAU: Phase II admission for fall 2027
update public.universities set
  application_deadline_fall = '15 يناير 2027',
  admissions_url  = 'https://www.lau.edu.lb/apply/freshman.php',
  deadline_source = 'https://www.lau.edu.lb/apply/deadlines.php',
  last_verified_at = now()
where id = 2;

-- USJ: 2027-2028 admission file (early 19 Oct–17 Dec 2026, regular 1 Feb–18 Jun 2027, late until 20 Aug 2027)
update public.universities set
  application_deadline_fall = '18 يونيو 2027',
  application_open_date     = '19 أكتوبر 2026',
  admissions_url  = 'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
  deadline_source = 'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
  last_verified_at = now()
where id = 4;

-- Balamand: "For Regular Admission to the Fall Semester 2027-2028, the deadline is End of July, 2027"
update public.universities set
  application_deadline_fall = 'نهاية يوليو 2027',
  admissions_url  = 'https://www.balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx',
  deadline_source = 'https://www.balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx',
  last_verified_at = now()
where id = 6;

-- USEK: online application for Fall 2027-2028 open until Aug 13 (academic calendar)
update public.universities set
  application_deadline_fall = '13 أغسطس 2027',
  application_open_date     = '2 نوفمبر 2026',
  admissions_url  = 'https://www.usek.edu.lb/admission',
  deadline_source = 'https://academiccalendar.usek.edu.lb/',
  last_verified_at = now()
where id = 7;

-- NDU: application window December 7, 2026 to July 20, 2027 (Regular III)
update public.universities set
  application_deadline_fall = '20 يوليو 2027',
  application_open_date     = '7 ديسمبر 2026',
  admissions_url  = 'https://www.ndu.edu.lb/admissions/overview',
  deadline_source = 'https://www.ndu.edu.lb/admissions/important-dates',
  last_verified_at = now()
where id = 8;

-- Antonine University: Fall Semester 2027, last regular session July 9, 2027 (late sessions to 7 Sep 2027)
update public.universities set
  application_deadline_fall = '9 يوليو 2027',
  admissions_url  = 'https://www.ua.edu.lb/en/undergraduate/application',
  deadline_source = 'https://ua.edu.lb/en/office-of-orientation-and-admissions/important-dates',
  last_verified_at = now()
where id = 15;

-- ESA: BBA "Regular application deadline: Friday, May 28, 2027"
update public.universities set
  application_deadline_fall = '28 مايو 2027',
  admissions_url  = 'https://www.esa.edu.lb/english/bachelor-in-business-administration',
  deadline_source = 'https://www.esa.edu.lb/english/bachelor-in-business-administration',
  last_verified_at = now()
where id = 19;

-- LGU: applications accepted all year (early admission for Fall 2027 closes March 31, 2027)
update public.universities set
  application_deadline_fall = 'تقديم مفتوح حتى اكتمال المقاعد',
  admissions_url  = 'https://www.lgu.edu.lb/admissions/undergraduate-studies',
  deadline_source = 'https://www.lgu.edu.lb/admissions/undergraduate-studies',
  last_verified_at = now()
where id = 29;

-- Admissions pages only (no Fall 2027 deadline published yet). Deadline left untouched.
update public.universities u set admissions_url = v.url
from (values
  (5,  'https://www.bau.edu.lb/Admissions/TransferStudents'),
  (9,  'https://liu.edu.lb/cms26/public/page.php?slug=freshman'),
  (10, 'https://s1.aust.edu.lb/UndergraduateApp/UndergradInstructions.aspx?Lang=En'),
  (11, 'https://www.haigazian.edu.lb/admissions/undergraduate-admissions/admissions-information/'),
  (13, 'https://www.rhu.edu.lb/prospective-students/before-applying'),
  (14, 'https://www.aut.edu/admissions-copy/'),
  (16, 'https://www.jinan.edu.lb/pages/en/undergraduate'),
  (17, 'https://www.mubs.edu.lb/en/admission/apply.aspx'),
  (20, 'https://meu.edu.lb/application-procedure/'),
  (21, 'https://web.aou.edu.lb/admission/Pages/default.aspx'),
  (22, 'https://aul.edu.lb/admissions.php'),
  (23, 'https://usf.edu.lb/landing/admission-et-inscription'),
  (25, 'https://auce.edu.lb/apply_now'),
  (26, 'https://mub.edu.lb/apply-online/'),
  (27, 'https://ulf.edu.lb/pages/admissions.php'),
  (28, 'https://wordpress.lcu.edu.lb/lcu-apply-now/'),
  (30, 'https://new.ut.edu.lb/admission/'),
  (31, 'http://www.biu.edu.lb/pages/admission/applications.php'),
  (32, 'https://www.gu.edu.lb/admissions'),
  (33, 'https://www.cityu.edu.lb/en/admissions'),
  (34, 'https://pu.edu.lb/registrar-calendar'),
  (35, 'https://usal.edu.lb/?p=6413'),
  (37, 'https://aku.edu.lb/admissions'),
  (39, 'https://app.eiu.edu.lb/'),
  (40, 'https://www.iu.edu.lb/newIUwebsite/public/admissions.php')
) as v(id, url)
where u.id = v.id and u.admissions_url is null;

-- 3. Scholarships open on 2026-12-05 with a deadline after 2026-12-10 -------
-- Several rows share one official page (LAU, AUS, USJ), so the duplicate guard is (url, name).
insert into public.scholarships
  (name, org, amount, deadline, type, fields, region, min_gpa, description, url,
   emoji, tag, tag_color, active, country_code, country_scope, is_featured)
select v.name, v.org, v.amount, v.deadline, v.type, v.fields, 'all', v.min_gpa, v.description, v.url,
       v.emoji, v.tag, v.tag_color, true, 'LB', '{LB}', false
from (values
  ('منحة الجدارة من LAU (خريف 2027)', 'LAU', 'تغطية 100% من الأقساط', '31 يناير 2027', 'merit',
   array['جميع التخصصات'], null::numeric,
   'للطلاب اللبنانيين في صفّهم الثانوي الأخير (بكالوريا لبنانية أو فرنسية أو IB). تتطلب طلبًا إلكترونيًا منفصلًا، وتُقيَّم على التفوق الأكاديمي والقيادة والنشاطات ونتيجة SAT.',
   'https://lau.edu.lb/merit', '🎓', 'جدارة', 'bg-blue-100 text-blue-700'),
  ('منحة SAT من LAU (خريف 2027)', 'LAU', '50% من الأقساط', '15 يناير 2027', 'merit',
   array['جميع التخصصات'], null,
   'تُمنح تلقائيًا للطلاب المقبولين الجدد الحاصلين على 1400 وما فوق في SAT، ويجب الحفاظ على معدل تراكمي 3.50 من 4.',
   'https://lau.edu.lb/merit', '📝', 'SAT', 'bg-blue-100 text-blue-700'),
  ('المساعدة المالية من LAU للطلاب الجدد (خريف 2027)', 'LAU', 'غير محدد', '30 أبريل 2027', 'need',
   array['جميع التخصصات'], null,
   'طلب المساعدة المالية المبنية على الحاجة للطلاب الجدد في خريف 2027، وفُتح باب التقديم في 1 أكتوبر 2026.',
   'https://www.lau.edu.lb/apply/deadlines.php', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('المنحة الرياضية من LAU (خريف 2027)', 'LAU', 'غير محدد', '30 مايو 2027', 'merit',
   array['جميع التخصصات'], null,
   'منحة للرياضيين المتقدمين إلى LAU لفصل خريف 2027.',
   'https://www.lau.edu.lb/apply/deadlines.php', '🏅', 'رياضة', 'bg-orange-100 text-orange-700'),
  ('منحة Magis L من USJ (2027-2028)', 'USJ', 'تخفيض على الأقساط لأول ثلاث سنوات', '8 فبراير 2027', 'merit',
   array['جميع تخصصات الإجازة'], null,
   'منحة أكاديمية غير اجتماعية لطلاب السنة الأولى. 8 فبراير 2027 للاختصاصات بلا مباراة دخول و22 فبراير 2027 للاختصاصات بمباراة (القبول المبكر)، ومهل لاحقة في 16 يونيو و30 أغسطس 2027.',
   'https://usj.edu.lb/en/aide/magis', '🏛️', 'جدارة', 'bg-blue-100 text-blue-700'),
  ('الملف الاجتماعي للطالب في USJ (2027-2028)', 'USJ', 'غير محدد', '16 يناير 2027', 'need',
   array['جميع التخصصات'], null,
   'مساعدة حسب الحاجة عبر الدائرة الاجتماعية. آخر مهلة لتقديم الملف للقبول المبكر 16 يناير 2027، ثم 16 يونيو و30 أغسطس 2027.',
   'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة جامعة خليفة للطلاب الدوليين (خريف 2027)', 'Khalifa University', 'حتى تغطية كاملة للأقساط', '1 فبراير 2027', 'merit',
   array['الهندسة','العلوم','الطب'], null,
   'منحة على أربع فئات (100% أو 75% أو 50% أو 25% من الأقساط مع الكتب) تُقيَّم تلقائيًا عند القبول في أبوظبي. يجب أن يكون المتقدم قد تخرج من الثانوية خلال آخر سنتين، مع IELTS 6.0 أو TOEFL 79.',
   'https://www.ku.ac.ae/undergraduate-scholarships', '🇦🇪', 'الخليج', 'bg-purple-100 text-purple-700'),
  ('منحة الرئيس من الجامعة الأمريكية في الشارقة', 'AUS', 'تغطية كاملة للأقساط مع سكن وراتب شهري', '1 أبريل 2027', 'merit',
   array['جميع التخصصات'], 98,
   'تغطي 100% من الأقساط ورسوم المختبرات مع راتب شهري وسكن جامعي وتذاكر سفر وتأمين صحي. للطلاب من خارج الإمارات: 98% في الصفوف 10 و11 و12، وSAT 1400، وIELTS 7.0. تتطلب مقالًا وفيديو وتوصيتين.',
   'https://www.aus.edu/admissions/financial-grants-and-scholarships', '🌟', 'تغطية كاملة', 'bg-green-100 text-green-700'),
  ('المنحة المالية من AUS للطلاب المقبولين الجدد', 'AUS', 'غير محدد', '10 يونيو 2027', 'need',
   array['جميع التخصصات'], null,
   'منحة حسب الحاجة والأداء الأكاديمي للطلاب الجدد الحاصلين على رسالة قبول من AUS لخريف 2027، وقد تشمل جزءًا من رسوم السكن.',
   'https://www.aus.edu/admissions/financial-grants-and-scholarships', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة التميّز من الجامعة الأمريكية بالقاهرة (فئة التنوع الدولي)', 'AUC', 'حتى 30% من الأقساط', '1 يونيو 2027', 'merit',
   array['جميع التخصصات'], null,
   'للمتقدمين إلى AUC كطلاب دوليين. القبول المبكر حتى 1 فبراير 2027 والقبول العادي حتى 1 يونيو 2027.',
   'https://www.aucegypt.edu/admissions/scholarships/excellence-program', '🇪🇬', 'دولي', 'bg-purple-100 text-purple-700'),
  ('منحة International Scholar من جامعة تورنتو', 'University of Toronto', 'غير محدد', '15 يناير 2027', 'merit',
   array['الآداب والعلوم','الهندسة'], null,
   'يُنظر تلقائيًا في الطلاب الدوليين المقبولين في الآداب والعلوم والهندسة وحرمَي UTM وUTSC. آخر مهلة للتقديم إلى الجامعة 15 يناير 2027.',
   'https://future.utoronto.ca/media/1081/download', '🇨🇦', 'دولي', 'bg-purple-100 text-purple-700'),
  ('المساعدة المالية من جامعة ييل للطلاب الدوليين', 'Yale University', 'تغطية 100% من الحاجة المالية', '15 فبراير 2027', 'need',
   array['جميع التخصصات'], null,
   'تغطي ييل كامل الحاجة المالية المثبتة دون قروض بغض النظر عن الجنسية، والقبول لا يأخذ الوضع المادي بالاعتبار. آخر مهلة لطلب المساعدة للقرار العادي 15 فبراير 2027.',
   'https://finaid.yale.edu/apply/prospective', '🇺🇸', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة KAIST للطلاب الدوليين', 'KAIST', 'إعفاء كامل من الأقساط مع راتب شهري', '14 يناير 2027', 'merit',
   array['العلوم','الهندسة'], null,
   'إعفاء من الأقساط لثمانية فصول مع 350,000 وون شهريًا وتأمين صحي، وتُمنح تلقائيًا للطلاب الدوليين المقبولين. التقديم من 10 نوفمبر 2026 حتى 14 يناير 2027 للدخول في أغسطس 2027.',
   'https://admission.kaist.ac.kr/intl-undergraduate/support/scholarships/kaist', '🇰🇷', 'دولي', 'bg-purple-100 text-purple-700'),
  ('منحة Émile Boutmy للبكالوريوس من Sciences Po', 'Sciences Po', 'إعفاء كامل أو 9,500 يورو من الأقساط', '13 يناير 2027', 'mixed',
   array['العلوم الاجتماعية','العلوم الإنسانية'], null,
   'للطلاب من مدارس ثانوية خارج أوروبا وأسر لا تدفع الضرائب في الاتحاد الأوروبي. يجب طلبها ضمن طلب القبول نفسه ولا يمكن إضافتها لاحقًا.',
   'https://www.sciencespo.fr/students/en/fees-funding/bursaries-financial-aid/emile-boutmy-scholarship/', '🇫🇷', 'أوروبا', 'bg-purple-100 text-purple-700'),
  ('منح جامعة Duke Kunshan ومساعداتها المالية', 'Duke Kunshan University', 'حتى تغطية كاملة للأقساط', '4 يناير 2027', 'mixed',
   array['جميع التخصصات'], null,
   'يُنظر في منح الجدارة تلقائيًا، ويجب اختيار طلب المساعدة المالية عند التقديم للقبول العادي لخريف 2027 (آخر مهلة 4 يناير 2027).',
   'https://admissions.dukekunshan.edu.cn/en/how-to-apply/', '🇨🇳', 'دولي', 'bg-purple-100 text-purple-700')
) as v(name, org, amount, deadline, type, fields, min_gpa, description, url, emoji, tag, tag_color)
where not exists (
  select 1 from public.scholarships s where s.url = v.url and s.name = v.name
);

-- 4. Provenance (columns added by 20261205_opportunity_sources.sql; skip if absent)
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'scholarships' and column_name = 'source')
     and exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'scholarships' and column_name = 'last_verified_at')
  then
    execute $q$
      update public.scholarships set source = 'verified', last_verified_at = now()
      where url in (
        'https://lau.edu.lb/merit',
        'https://lau.edu.lb/merit',
        'https://www.lau.edu.lb/apply/deadlines.php',
        'https://www.lau.edu.lb/apply/deadlines.php',
        'https://usj.edu.lb/en/aide/magis',
        'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
        'https://www.ku.ac.ae/undergraduate-scholarships',
        'https://www.aus.edu/admissions/financial-grants-and-scholarships',
        'https://www.aus.edu/admissions/financial-grants-and-scholarships',
        'https://www.aucegypt.edu/admissions/scholarships/excellence-program',
        'https://future.utoronto.ca/media/1081/download',
        'https://finaid.yale.edu/apply/prospective',
        'https://admission.kaist.ac.kr/intl-undergraduate/support/scholarships/kaist',
        'https://www.sciencespo.fr/students/en/fees-funding/bursaries-financial-aid/emile-boutmy-scholarship/',
        'https://admissions.dukekunshan.edu.cn/en/how-to-apply/'
      )
    $q$;
  end if;
end $$;

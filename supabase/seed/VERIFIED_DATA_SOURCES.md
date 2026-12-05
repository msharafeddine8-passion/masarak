# Verified data sources — migration `20261206_verified_data.sql`

All facts were read on the institution's or provider's own official page on **2026-12-05**. No aggregators, news sites or previous-year dates were used. Where a university publishes several rounds, the DB value (`application_deadline_fall`) is the last regular round; the other rounds are listed here.

## Universities — Fall 2027 undergraduate deadlines (9 found)

| id | University | DB value | Other rounds / notes | Source (checked 2026-12-05) |
|---|---|---|---|---|
| 1 | AUB | 20 ديسمبر 2026 (opens 1 نوفمبر 2026) | Early Merit 1 Jul – 31 Oct 2026 (closed). Decisions by end of March 2027 | https://www.aub.edu.lb/admissions/Pages/Deadlines.aspx |
| 2 | LAU | 15 يناير 2027 | Phase I 1 Nov 2026 (closed). Phase II is the latest published round | https://www.lau.edu.lb/apply/deadlines.php |
| 4 | USJ | 18 يونيو 2027 (opens 19 أكتوبر 2026) | Early 19 Oct – 17 Dec 2026; Regular 1 Feb – 18 Jun 2027; Late from 19 Jun to 20 Aug 2027 | https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf and https://usj.edu.lb/sites/usj/files/2024-10/english-sio.pdf (2027-2028 guide) |
| 6 | Balamand | نهاية يوليو 2027 | Early: end of January 2027 | https://www.balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx |
| 7 | USEK | 13 أغسطس 2027 (opens 2 نوفمبر 2026) | Admission with scholarship: 25 Feb 2027. The calendar marks some dates as tentative | https://academiccalendar.usek.edu.lb/ |
| 8 | NDU | 20 يوليو 2027 (opens 7 ديسمبر 2026) | Early 22 Jan 2027; Regular I 16 Mar; Regular II 1 Jun; Regular III 20 Jul 2027 (noon) | https://www.ndu.edu.lb/admissions/important-dates |
| 15 | Antonine (UA) | 9 يوليو 2027 | Early session 1: 2 Dec 2026 (closed); regular 24 Feb, 12 May, 9 Jul 2027; late 16 Aug and 7 Sep 2027 | https://ua.edu.lb/en/office-of-orientation-and-admissions/important-dates |
| 19 | ESA (BBA) | 28 مايو 2027 | Early bird before 11 Dec 2026 | https://www.esa.edu.lb/english/bachelor-in-business-administration |
| 29 | LGU | تقديم مفتوح حتى اكتمال المقاعد | Applications accepted year-round; Early Admission for Fall 2027 closes 31 Mar 2027 | https://www.lgu.edu.lb/admissions/undergraduate-studies |

## Universities — not verified (deadline left as is)

`admissions_url` was filled from the official site where one was found (25 universities).

| id | University | Why not |
|---|---|---|
| 3 | Lebanese University (UL) | No central admissions page; each faculty posts its own entrance-exam notice. Only 2026-2027 notices online (e.g. Public Health exam 21 Jul 2026). Recheck from May 2027. admissions_url left null |
| 5 | BAU | Fall 2027-28 deadline 24 Feb 2027 (opens 16 Nov 2026) appears only on the Transfer Students page; the academic calendar lists "Admission Applications for academic year 2027-2028 (first round)" on 7 Dec 2026 and exams 27 Feb 2027. Conflicting/unclear for freshmen, so not written |
| 9 | LIU | No dates on freshman/undergraduate pages |
| 10 | AUST | "within the deadline set by the campus", no date |
| 11 | Haigazian | "Last Day to Apply for Fall: April 1" with no year |
| 12 | IUL | No dates; site carries casino/betting spam pages (looks compromised), so admissions_url left null |
| 13 | RHU | Deadlines with no year (31 May early, 25 Aug) |
| 14 | AUT | "Mid-May" / "End of July", no year |
| 16 | Jinan (Tripoli) | "From May until the end of September", no year |
| 17 | MUBS | Only "Early Admissions For Fall 26-27" |
| 18 | La Sagesse (ULS) | Site returned HTTP 500 |
| 20 | MEU | Only 2026-2027 |
| 21 | AOU | No dates |
| 22 | AUL | "Admissions 2026–2027" only |
| 23 | HFU / USF | hfu.edu.lb does not resolve; usf.edu.lb has no dates |
| 24 | Imam Ouzai | 2026-2027 only, no deadline; spam under /kcfinder/upload/ (looks compromised), admissions_url left null |
| 25 | AUCE | Only 2025-2026 |
| 26 | Makassed (mub.edu.lb) | "Admission timeline" heading with no dates |
| 27 | ULF | No dates |
| 28 | LCU | Timeline is an image, not readable |
| 30 | University of Tripoli (UT) | No dates; only a 2026-2027 calendar PDF |
| 31 | BIU | Only PDF forms |
| 32 | Global University (gu.edu.lb) | No dates |
| 33 | CityU (North) | Only Fall 2026 deadlines (11 May / 13 Aug / 21 Sep 2026) |
| 34 | Phoenicia | Latest entry is Fall 2026-27 (25 Sep 2026) |
| 35 | SAL (usal.edu.lb) | No admissions dates |
| 36 | ISAE-Cnam | Site could not be fetched; admissions_url left null |
| 37 | AKU | No dates |
| 38 | Al Maaref | Site returned 403; admissions_url left null |
| 39 | EIU (Tripoli) | No dates on the admissions page; apply portal app.eiu.edu.lb |
| 40 | IU | No dates |

Domains in `universities.url` that look outdated: hfu.edu.lb → usf.edu.lb, mucb.edu.lb → mub.edu.lb, global.edu.lb → gu.edu.lb, sal.edu.lb → usal.edu.lb, upa.edu.lb → ua.edu.lb (not changed by this migration).

## Scholarships added (15, all deadlines after 2026-12-10)

| Scholarship | Deadline | Fact checked | Source (checked 2026-12-05) |
|---|---|---|---|
| LAU Merit Scholarship | 31 Jan 2027 | 100% tuition; Lebanese final-year students | https://www.lau.edu.lb/apply/deadlines.php, https://lau.edu.lb/merit |
| LAU SAT Scholarship | 15 Jan 2027 | 50% tuition; SAT ≥ 1400; keep GPA 3.50 | https://lau.edu.lb/merit |
| LAU financial aid, new students | 30 Apr 2027 | Opened 1 Oct 2026 | https://www.lau.edu.lb/apply/deadlines.php |
| LAU Athletic Scholarship | 30 May 2027 | — | https://www.lau.edu.lb/apply/deadlines.php |
| USJ Magis L | 8 Feb 2027 (22 Feb with exams; later 16 Jun, 30 Aug 2027) | Tuition reduction first 3 years | https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf, https://usj.edu.lb/en/aide/magis |
| USJ Dossier social étudiant | 16 Jan 2027 (later 16 Jun, 30 Aug 2027) | Need-based | https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf |
| Khalifa University international merit | 1 Feb 2027 | Tiers 100/75/50/25% + textbooks; IELTS 6.0 / TOEFL 79 | https://www.ku.ac.ae/undergraduate-admissions, https://www.ku.ac.ae/undergraduate-scholarships |
| AUS President's Scholarship | 1 Apr 2027 | Full tuition, stipend, housing; 98% grades 10–12, SAT 1400, IELTS 7.0 | https://www.aus.edu/admissions/financial-grants-and-scholarships |
| AUS Financial Grant | 10 Jun 2027 | Need + academics, admitted students | same |
| AUC Excellence (International Diversity) | 1 Jun 2027 (early 1 Feb 2027) | Up to 30% | https://www.aucegypt.edu/admissions/scholarships/excellence-program |
| U of Toronto International Scholar Award | 15 Jan 2027 | Automatic for admitted internationals; amount not stated in bulletin | https://future.utoronto.ca/media/1081/download |
| Yale need-based aid | 15 Feb 2027 (aid, Regular Decision) | 100% of need, any citizenship, need-blind | https://finaid.yale.edu/apply/prospective |
| KAIST International Student Scholarship | 14 Jan 2027, 6 PM KST | Full tuition 8 semesters + 350,000 KRW/month | https://admission.kaist.ac.kr/intl-undergraduate/application/ApplicationGuide/ApplicationTimeline |
| Sciences Po Émile Boutmy (Bachelor) | 13 Jan 2027 | Full exemption or €9,500 | https://www.sciencespo.fr/students/en/fees-funding/bursaries-financial-aid/emile-boutmy-scholarship/ |
| Duke Kunshan merit + aid | 4 Jan 2027 | Up to full tuition | https://admissions.dukekunshan.edu.cn/en/how-to-apply/ |

## Scholarships checked but not added

- Brown international aid (1 Feb 2027): policy text on the page still refers to fall 2025 entry.
- Georgetown Qatar need-based grants (15 Jan 2027): page does not say internationals receive aid.
- NYU Abu Dhabi, Harvard, MIT, Bowdoin: deadlines printed without a year.
- MBZUAI Tahnoon bin Zayed (1 Feb 2027 per search copy): official page blocked fetching.
- Bocconi4Access: non-EU first-year eligibility not explicit.
- AUB need-based aid: no published date (set per applicant). USJ Bourse d'excellence: "within 30 days" of 2027 Bac results.
- No 2027 date yet: Stipendium Hungaricum, Türkiye Bursları, Chinese Government (Lebanon), Brunei, Romania, Korea GKS, Qatar University, HBKU (no undergraduate funding), Northwestern Qatar, CMU-Q, VCUarts Qatar; NDU, Balamand, USEK, BAU, UL, Jinan scholarship deadlines.
- Closed: U of T Pearson (6 Nov 2026), UBC International Scholars (2 Dec 2026), US-MEPI Tomorrow's Leaders, MEXT 2027 (Lebanon), KAIST early round.
- Not eligible / not undergraduate: KAUST Gifted (Saudi only), Mastercard Foundation (Africans), Chevening, Fulbright.

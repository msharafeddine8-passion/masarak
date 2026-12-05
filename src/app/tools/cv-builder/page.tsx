"use client";
import { useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

// ─── Types ────────────────────────────────────────────────────────────────────
type Exp  = { id: number; company: string; role: string; location: string; start: string; end: string; current: boolean; bullets: string[] };
type Edu  = { id: number; school: string; degree: string; field: string; graduation: string; gpa: string; honors: string };
type Proj = { id: number; name: string; desc: string; tech: string; link: string };
type Cert = { id: number; name: string; issuer: string; year: string };
type Lang = { id: number; lang: string; level: string };

type CV = {
  firstName: string; lastName: string; title: string;
  email: string; phone: string; location: string;
  linkedin: string; github: string; website: string;
  summary: string;
  experiences: Exp[];
  educations: Edu[];
  skillGroups: string;   // pipe-separated groups: "JS, React | Python | SQL"
  languages: Lang[];
  certifications: Cert[];
  projects: Proj[];
};

type Template = "harvard" | "modern" | "clean" | "bold";
type TabKey   = "personal" | "experience" | "education" | "skills" | "projects";

// ─── UID helper ───────────────────────────────────────────────────────────────
// FIX-08: start counter ABOVE the static IDs (1-20) used in EMPTY_CV + SAMPLE_CV
// so server-rendered IDs (which are deterministic literals) always match the client.
// Mutable module-level counters used in const initializers cause hydration errors
// because Next.js re-uses module instances across SSR requests.
let _uid = 20;
const uid = () => ++_uid;

// ─── Default data (literal IDs — never uid() in top-level consts) ─────────────
const EMPTY_CV: CV = {
  firstName: "", lastName: "", title: "",
  email: "", phone: "", location: "",
  linkedin: "", github: "", website: "",
  summary: "",
  experiences:    [{ id: 1, company: "", role: "", location: "", start: "", end: "", current: false, bullets: ["", "", ""] }],
  educations:     [{ id: 2, school: "", degree: "", field: "", graduation: "", gpa: "", honors: "" }],
  skillGroups:    "",
  languages:      [{ id: 3, lang: "", level: "Fluent" }],
  certifications: [{ id: 4, name: "", issuer: "", year: "" }],
  projects:       [{ id: 5, name: "", desc: "", tech: "", link: "" }],
};

const SAMPLE_CV: CV = {
  firstName: "Ahmad", lastName: "Mansour",
  title: "Full-Stack Software Engineer",
  email: "ahmad.mansour@email.com", phone: "+1 (555) 234-5678",
  location: "Beirut, Lebanon",
  linkedin: "linkedin.com/in/ahmadmansour",
  github: "github.com/ahmadm",
  website: "ahmadmansour.dev",
  summary: "Results-driven Software Engineer with 3+ years building scalable web applications. Passionate about clean architecture, performance optimization, and delivering exceptional user experiences. Proven ability to lead cross-functional teams and ship production-grade products on time.",
  experiences: [
    { id: 6, company: "TechStart Lebanon", role: "Senior Software Engineer",
      location: "Beirut, Lebanon", start: "Jan 2023", end: "", current: true,
      bullets: [
        "Led development of a B2B SaaS platform serving 5,000+ users, reducing page load time by 40%",
        "Architected microservices infrastructure using Node.js and Docker, achieving 99.9% system uptime",
        "Mentored 3 junior developers and introduced code review practices that reduced bug rate by 35%",
      ] },
    { id: 7, company: "Digital Agency Beirut", role: "Front-End Developer",
      location: "Remote", start: "Jun 2021", end: "Dec 2022", current: false,
      bullets: [
        "Built 15+ client websites using React and Next.js, improving client NPS scores by 25 points",
        "Achieved 95+ Lighthouse performance scores across all delivered projects",
      ] },
  ],
  educations: [
    { id: 8, school: "American University of Beirut (AUB)", degree: "B.S.",
      field: "Computer Engineering", graduation: "May 2021", gpa: "3.8 / 4.0", honors: "Dean's List" },
  ],
  skillGroups: "JavaScript, TypeScript, React, Next.js | Node.js, Python, REST APIs | AWS, Docker, PostgreSQL | Git, Agile/Scrum",
  languages: [
    { id: 9,  lang: "Arabic",  level: "Native" },
    { id: 10, lang: "English", level: "Fluent" },
    { id: 11, lang: "French",  level: "Intermediate" },
  ],
  certifications: [
    { id: 12, name: "AWS Certified Developer – Associate", issuer: "Amazon Web Services", year: "2023" },
    { id: 13, name: "Google Professional Cloud Architect", issuer: "Google", year: "2022" },
  ],
  projects: [
    { id: 14, name: "MasarakLB Platform",
      desc: "Lebanese student guidance platform connecting 5,000+ students with universities and scholarships",
      tech: "Next.js, Supabase, TypeScript", link: "masaraklb.com" },
    { id: 15, name: "AI Career Advisor",
      desc: "Chat-based career guidance using NLP to match student profiles with job opportunities",
      tech: "Python, FastAPI, OpenAI, React", link: "github.com/ahmadm/ai-career" },
  ],
};

const LANG_LEVELS = ["Native", "Fluent", "Advanced", "Intermediate", "Basic"];

// ─── CV language (Arabic RTL or English) ──────────────────────────────────────
// The switch drives both the builder interface and the exported PDF: section
// titles, labels, direction (rtl/ltr) and fonts. Language levels are stored as
// English keys and translated for display.
type CvLang = "en" | "ar";

const AR_FONT = "'Noto Naskh Arabic','Noto Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif";

const LEVEL_AR: Record<string, string> = {
  Native: "اللغة الأم", Fluent: "بطلاقة", Advanced: "متقدّم", Intermediate: "متوسّط", Basic: "مبتدئ",
};
function levelLabel(level: string, lang: CvLang) {
  return lang === "ar" ? LEVEL_AR[level] ?? level : level;
}

const CV_TEXT = {
  en: {
    yourName: "Your Name", your: "Your", name: "Name", present: "Present", inField: " in ", gpa: "GPA", tech: "Technologies",
    summary: "Summary", proSummary: "Professional Summary", experience: "Experience", education: "Education",
    skills: "Skills", projects: "Projects", certifications: "Certifications", languages: "Languages",
    certsLangs: "Certifications & Languages", contact: "Contact",
  },
  ar: {
    yourName: "اسمك الكامل", your: "اسمك", name: "الكامل", present: "حتى الآن", inField: " في ", gpa: "المعدّل", tech: "التقنيات",
    summary: "نبذة", proSummary: "نبذة مهنية", experience: "الخبرات", education: "التعليم",
    skills: "المهارات", projects: "المشاريع", certifications: "الشهادات", languages: "اللغات",
    certsLangs: "الشهادات واللغات", contact: "التواصل",
  },
};

// Builder interface strings, in the CV's language.
const UI = {
  en: {
    cvLang: "CV language:", crumbTools: "Tools", crumbBuilder: "CV Builder", sample: "📋 Sample CV", clear: "🗑️ Clear", export: "⬇️ Export PDF",
    tplLabel: "Template:", tplHarvard: "Classic — Serif", tplModern: "Blue — Modern", tplClean: "Clean — Grid", tplBold: "Two columns — Dark",
    tabPersonal: "👤 Personal", tabExperience: "💼 Experience", tabEducation: "🎓 Education", tabSkills: "⚡ Skills", tabProjects: "🚀 Projects",
    preview: "👁️ Live Preview", previewNote: "Exports as an English A4 PDF",
    personalInfo: "Personal Information", firstName: "First Name *", lastName: "Last Name *", proTitle: "Professional Title",
    email: "Email", phone: "Phone", location: "Location", website: "Website / Portfolio", proSummary: "Professional Summary *",
    writeIn: "💡 Write in English — the CV will be in English", aiImprove: "AI Improve", aiTitle: "Improve with AI",
    experienceN: "💼 Experience #", remove: "✕ Remove", company: "Company *", jobTitle: "Job Title *", startDate: "Start Date", endDate: "End Date",
    current: "Current", bullets: "Achievements / Bullets *", bulletsTip: "💡 Start each bullet with a strong verb + numbers: \"Led...\", \"Built...\", \"Increased X by Y%\"",
    addBullet: "+ Add bullet", addExperience: "+ Add Experience",
    educationN: "🎓 Education #", school: "University / Institution *", degree: "Degree", field: "Field of Study", graduation: "Graduation",
    gpaOpt: "GPA (optional)", honors: "Honors / Awards", addEducation: "+ Add Education",
    techSkills: "⚡ Skills", skillsTip: "Separate groups with | — e.g. \"React, Node.js | Python, ML | AWS, Docker\"",
    languages: "🌐 Languages", addLanguage: "+ Add language", certifications: "🏆 Certifications", addCert: "+ Add certification",
    projTip: "Projects are crucial for students. Include 2–4 strong projects with measurable impact.", proTip: "Pro tip:",
    projectN: "🚀 Project #", projName: "Project Name *", projLink: "Live URL / GitHub", projDesc: "Description *", projTech: "Technologies Used", addProject: "+ Add Project",
    ph: {
      first: "Ahmad", last: "Mansour", title: "Software Engineer", location: "City, Country", summary: "Results-driven professional with X years of experience in... Skilled in... Passionate about...",
      company: "Company Name", role: "Software Engineer", start: "Jan 2022", end: "Dec 2023", bullet: "Led development of X feature, resulting in Y% improvement...",
      school: "University name", degree: "B.S. / M.S.", field: "Computer Science", graduation: "May 2024", honors: "Dean's List",
      skills: "JavaScript, TypeScript, React | Node.js, Python | AWS, Docker | Git, Agile", lang: "English", cert: "Certification name", issuer: "Issuing org",
      projName: "My Awesome Project", projDesc: "Brief description of what it does, who uses it, and impact...", projTech: "React, Node.js, PostgreSQL, AWS",
    },
  },
  ar: {
    cvLang: "لغة السيرة:", crumbTools: "الأدوات", crumbBuilder: "منشئ السيرة الذاتية", sample: "📋 نموذج جاهز", clear: "🗑️ مسح", export: "⬇️ تصدير PDF",
    tplLabel: "القالب:", tplHarvard: "كلاسيكي", tplModern: "أزرق — حديث", tplClean: "نظيف — شبكة", tplBold: "عمودان — داكن",
    tabPersonal: "👤 معلوماتي", tabExperience: "💼 الخبرات", tabEducation: "🎓 التعليم", tabSkills: "⚡ المهارات", tabProjects: "🚀 المشاريع",
    preview: "👁️ معاينة مباشرة", previewNote: "سيُصدَّر بالعربية (من اليمين لليسار) كملف PDF بحجم A4",
    personalInfo: "المعلومات الشخصية", firstName: "الاسم *", lastName: "الشهرة *", proTitle: "المسمّى أو الهدف المهني",
    email: "البريد الإلكتروني", phone: "الهاتف", location: "المدينة", website: "موقع أو أعمال (Portfolio)", proSummary: "نبذة مهنية *",
    writeIn: "💡 اكتب بالعربية — السيرة ستُصدَّر بالعربية", aiImprove: "تحسين بالذكاء الاصطناعي", aiTitle: "حسّن النص بالذكاء الاصطناعي",
    experienceN: "💼 خبرة رقم ", remove: "✕ حذف", company: "الجهة أو الشركة *", jobTitle: "المسمّى الوظيفي *", startDate: "تاريخ البدء", endDate: "تاريخ الانتهاء",
    current: "ما زلت فيها", bullets: "الإنجازات والمهام *", bulletsTip: "💡 ابدأ كل نقطة بفعل واضح وأرقام إن وُجدت: «نظّمتُ…»، «درّبتُ…»، «رفعتُ… بنسبة…»",
    addBullet: "+ أضف نقطة", addExperience: "+ أضف خبرة",
    educationN: "🎓 تعليم رقم ", school: "المدرسة أو الجامعة *", degree: "الشهادة", field: "الاختصاص أو الفرع", graduation: "سنة التخرّج",
    gpaOpt: "المعدّل (اختياري)", honors: "تقديرات وجوائز", addEducation: "+ أضف تعليمًا",
    techSkills: "⚡ المهارات", skillsTip: "افصل بين المجموعات بـ | — مثل: «Word، Excel | العمل ضمن فريق، التواصل | التصميم»",
    languages: "🌐 اللغات", addLanguage: "+ أضف لغة", certifications: "🏆 الشهادات والدورات", addCert: "+ أضف شهادة",
    projTip: "المشاريع والأنشطة مهمّة جدًا للطلاب. أضف من 2 إلى 4 مشاريع أو أنشطة واضحة الأثر.", proTip: "نصيحة:",
    projectN: "🚀 مشروع رقم ", projName: "اسم المشروع أو النشاط *", projLink: "رابط (اختياري)", projDesc: "الوصف *", projTech: "الأدوات أو المهارات المستخدمة", addProject: "+ أضف مشروعًا",
    ph: {
      first: "أحمد", last: "منصور", title: "طالب ثانوي — مهتمّ بالبرمجة", location: "طرابلس، لبنان", summary: "طالب في الثالث الثانوي (علوم عامة)، أحب… وأتقن… وأبحث عن…",
      company: "اسم الجهة", role: "متطوّع / متدرّب", start: "تموز 2025", end: "أيلول 2025", bullet: "نظّمتُ نشاطًا لـ30 طالبًا…",
      school: "اسم المدرسة أو الجامعة", degree: "الشهادة الثانوية", field: "علوم عامة", graduation: "2027", honors: "تقدير جيّد جدًّا",
      skills: "Word، Excel، PowerPoint | العمل ضمن فريق، التواصل | Canva", lang: "العربية", cert: "اسم الشهادة أو الدورة", issuer: "الجهة المانحة",
      projName: "مشروع أو نشاط", projDesc: "ماذا فعلت، ولمن، وما النتيجة…", projTech: "Canva، Excel…",
    },
  },
};

const SAMPLE_CV_AR: CV = {
  firstName: "أحمد", lastName: "منصور",
  title: "طالب ثانوي — مهتمّ بهندسة الحاسوب",
  email: "ahmad.mansour@email.com", phone: "+961 70 000 000",
  location: "طرابلس، لبنان",
  linkedin: "", github: "github.com/ahmadm", website: "",
  summary: "طالب في الثالث الثانوي فرع العلوم العامة، أحبّ الرياضيات والبرمجة. شاركتُ في نادي الروبوتات في مدرستي وتطوّعتُ في تعليم الأطفال. أبحث عن تدريب صيفي أتعلّم فيه العمل الحقيقي.",
  experiences: [
    { id: 16, company: "جمعية محلية في طرابلس", role: "متطوّع في الدعم المدرسي",
      location: "طرابلس", start: "تموز 2025", end: "أيلول 2025", current: false,
      bullets: [
        "درّستُ الرياضيات لـ12 طالبًا من الصفوف المتوسطة مرّتين في الأسبوع",
        "حضّرتُ أوراق تمارين ساعدت معظمهم على تحسين علاماتهم",
      ] },
  ],
  educations: [
    { id: 17, school: "ثانوية في طرابلس", degree: "الشهادة الثانوية",
      field: "علوم عامة", graduation: "2027", gpa: "", honors: "" },
  ],
  skillGroups: "Word، Excel، PowerPoint | Python (أساسيات)، Scratch | العمل ضمن فريق، التواصل",
  languages: [
    { id: 18, lang: "العربية",   level: "Native" },
    { id: 19, lang: "الإنكليزية", level: "Advanced" },
    { id: 20, lang: "الفرنسية",  level: "Intermediate" },
  ],
  certifications: [],
  projects: [
    { id: 5, name: "روبوت يتجنّب العوائق", desc: "بنيتُ مع فريق النادي روبوتًا صغيرًا يتجنّب العوائق وعرضناه في معرض المدرسة",
      tech: "Arduino، C++", link: "" },
  ],
};

// ─── Template: Harvard ────────────────────────────────────────────────────────
function HarvardTemplate({ cv, lang }: { cv: CV; lang: CvLang }) {
  const T = CV_TEXT[lang];
  const ar = lang === "ar";
  const ls = (v: string) => (ar ? "normal" : v); // letter-spacing breaks Arabic joining
  const name   = [cv.firstName, cv.lastName].filter(Boolean).join(" ") || T.yourName;
  const groups = cv.skillGroups.split("|").map(g => g.trim()).filter(Boolean);
  const contact = [cv.email, cv.phone, cv.location, cv.linkedin, cv.github, cv.website].filter(Boolean);

  const SectionTitle = ({ children }: { children: React.ReactNode }) => (
    <div style={{ fontSize: "10.5px", fontWeight: "bold", letterSpacing: ls("1.5px"), textTransform: "uppercase",
      borderBottom: "1.5px solid #1a1a1a", paddingBottom: "2px", marginBottom: "7px", marginTop: "12px" }}>
      {children}
    </div>
  );

  return (
    <div style={{ fontFamily: ar ? AR_FONT : "Georgia,'Times New Roman',serif", color: "#1a1a1a", fontSize: "10.5px", lineHeight: "1.45", padding: "32px 40px" }}>
      <div style={{ textAlign: "center", marginBottom: "12px" }}>
        <div style={{ fontSize: "20px", fontWeight: "bold", letterSpacing: ls("3px"), textTransform: "uppercase" }}>{name}</div>
        {cv.title && <div style={{ fontSize: "11px", color: "#555", margin: "3px 0 6px" }}>{cv.title}</div>}
        <div style={{ fontSize: "9.5px", color: "#444", display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap" }}>
          {contact.map((c, i) => <span key={i}>{c}</span>)}
        </div>
      </div>
      <div style={{ borderTop: "2px solid #1a1a1a" }} />

      {cv.summary && (<>
        <SectionTitle>{T.summary}</SectionTitle>
        <p style={{ color: "#333", textAlign: "justify", margin: 0 }}>{cv.summary}</p>
      </>)}

      {cv.experiences.some(e => e.company || e.role) && (<>
        <SectionTitle>{T.experience}</SectionTitle>
        {cv.experiences.filter(e => e.company || e.role).map(exp => (
          <div key={exp.id} style={{ marginBottom: "9px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div>
                <b style={{ fontSize: "11px" }}>{exp.role}</b>
                {exp.location && <span style={{ color: "#555" }}> · {exp.location}</span>}
              </div>
              <span style={{ color: "#555", fontSize: "9.5px", flexShrink: 0 }}>{[exp.start, exp.current ? T.present : exp.end].filter(Boolean).join(" – ")}</span>
            </div>
            {exp.company && <div style={{ fontStyle: "italic", color: "#444", marginTop: "1px" }}>{exp.company}</div>}
            {exp.bullets.filter(b => b).length > 0 && (
              <ul style={{ margin: "3px 0 0 0", paddingInlineStart: "16px" }}>
                {exp.bullets.filter(b => b).map((b, i) => <li key={i} style={{ marginBottom: "2px" }}>{b}</li>)}
              </ul>
            )}
          </div>
        ))}
      </>)}

      {cv.educations.some(e => e.school || e.degree) && (<>
        <SectionTitle>{T.education}</SectionTitle>
        {cv.educations.filter(e => e.school || e.degree).map(edu => (
          <div key={edu.id} style={{ marginBottom: "7px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <b style={{ fontSize: "11px" }}>{edu.school}</b>
              <span style={{ color: "#555", fontSize: "9.5px", flexShrink: 0 }}>{edu.graduation}</span>
            </div>
            <div style={{ color: "#333" }}>{[edu.degree, edu.field].filter(Boolean).join(T.inField)}</div>
            {(edu.gpa || edu.honors) && (
              <div style={{ color: "#666", fontSize: "9.5px" }}>{[edu.gpa && `${T.gpa}: ${edu.gpa}`, edu.honors].filter(Boolean).join(" · ")}</div>
            )}
          </div>
        ))}
      </>)}

      {groups.length > 0 && (<>
        <SectionTitle>{T.skills}</SectionTitle>
        <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
          {groups.map((g, i) => <div key={i}>{g}</div>)}
        </div>
      </>)}

      {cv.projects.some(p => p.name) && (<>
        <SectionTitle>{T.projects}</SectionTitle>
        {cv.projects.filter(p => p.name).map(p => (
          <div key={p.id} style={{ marginBottom: "7px" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <b style={{ fontSize: "11px" }}>{p.name}</b>
              {p.link && <span style={{ fontSize: "9.5px", color: "#555" }}>{p.link}</span>}
            </div>
            {p.desc && <div style={{ color: "#333", marginTop: "1px" }}>{p.desc}</div>}
            {p.tech && <div style={{ fontStyle: "italic", color: "#666", fontSize: "9.5px" }}>{T.tech}: {p.tech}</div>}
          </div>
        ))}
      </>)}

      {cv.certifications.some(c => c.name) && (<>
        <SectionTitle>{T.certifications}</SectionTitle>
        {cv.certifications.filter(c => c.name).map(c => (
          <div key={c.id} style={{ display: "flex", justifyContent: "space-between", marginBottom: "3px" }}>
            <span>{c.name}{c.issuer ? ` · ${c.issuer}` : ""}</span>
            {c.year && <span style={{ color: "#666", fontSize: "9.5px", flexShrink: 0 }}>{c.year}</span>}
          </div>
        ))}
      </>)}

      {cv.languages.some(l => l.lang) && (<>
        <SectionTitle>{T.languages}</SectionTitle>
        <div style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
          {cv.languages.filter(l => l.lang).map(l => (
            <span key={l.id}><b>{l.lang}</b> <span style={{ color: "#666" }}>({levelLabel(l.level, lang)})</span></span>
          ))}
        </div>
      </>)}
    </div>
  );
}

// ─── Template: Modern ─────────────────────────────────────────────────────────
function ModernTemplate({ cv, lang }: { cv: CV; lang: CvLang }) {
  const T = CV_TEXT[lang];
  const ar = lang === "ar";
  const ls = (v: string) => (ar ? "normal" : v); // letter-spacing breaks Arabic joining
  const name   = [cv.firstName, cv.lastName].filter(Boolean).join(" ") || T.yourName;
  const groups = cv.skillGroups.split("|").map(g => g.trim()).filter(Boolean);

  const Sec = ({ title }: { title: string }) => (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "14px 0 8px" }}>
      <div style={{ fontSize: "11px", fontWeight: "bold", color: "#1a4a9f", letterSpacing: ls("1px"), textTransform: "uppercase", whiteSpace: "nowrap" }}>{title}</div>
      <div style={{ flex: 1, height: "1px", background: "#1a4a9f" }} />
    </div>
  );

  return (
    <div style={{ fontFamily: ar ? AR_FONT : "'Segoe UI',Arial,sans-serif", color: "#1a1a1a", fontSize: "10.5px", lineHeight: "1.5" }}>
      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, #1a2d5a, #1a4a9f)", color: "white", padding: "28px 36px" }}>
        <div style={{ fontSize: "26px", fontWeight: "800", letterSpacing: ls("0.5px"), marginBottom: "2px" }}>{name}</div>
        {cv.title && <div style={{ fontSize: "13px", opacity: 0.9, marginBottom: "10px" }}>{cv.title}</div>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "9.5px", opacity: 0.85 }}>
          {cv.email    && <span>✉ {cv.email}</span>}
          {cv.phone    && <span>📞 {cv.phone}</span>}
          {cv.location && <span>📍 {cv.location}</span>}
          {cv.linkedin && <span>in {cv.linkedin}</span>}
          {cv.github   && <span>⌥ {cv.github}</span>}
          {cv.website  && <span>🔗 {cv.website}</span>}
        </div>
      </div>

      <div style={{ padding: "4px 36px 28px" }}>
        {cv.summary && (<>
          <Sec title={T.proSummary} />
          <p style={{ color: "#444", margin: 0, lineHeight: "1.55" }}>{cv.summary}</p>
        </>)}

        {cv.experiences.some(e => e.company || e.role) && (<>
          <Sec title={T.experience} />
          {cv.experiences.filter(e => e.company || e.role).map(exp => (
            <div key={exp.id} style={{ marginBottom: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <div>
                  <span style={{ fontWeight: "700", fontSize: "11px" }}>{exp.role}</span>
                  {exp.company && <span style={{ color: "#1a4a9f", fontWeight: "600" }}> · {exp.company}</span>}
                </div>
                <span style={{ fontSize: "9.5px", color: "#888", flexShrink: 0 }}>{[exp.start, exp.current ? T.present : exp.end].filter(Boolean).join(" – ")}</span>
              </div>
              {exp.location && <div style={{ fontSize: "9.5px", color: "#888", marginTop: "1px" }}>📍 {exp.location}</div>}
              {exp.bullets.filter(b => b).length > 0 && (
                <ul style={{ margin: "4px 0 0 0", paddingInlineStart: "16px" }}>
                  {exp.bullets.filter(b => b).map((b, i) => <li key={i} style={{ color: "#444", marginBottom: "2px" }}>{b}</li>)}
                </ul>
              )}
            </div>
          ))}
        </>)}

        {cv.educations.some(e => e.school || e.degree) && (<>
          <Sec title={T.education} />
          {cv.educations.filter(e => e.school || e.degree).map(edu => (
            <div key={edu.id} style={{ marginBottom: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: "700", fontSize: "11px" }}>{edu.school}</span>
                <span style={{ fontSize: "9.5px", color: "#888", flexShrink: 0 }}>{edu.graduation}</span>
              </div>
              <div style={{ color: "#444" }}>{[edu.degree, edu.field].filter(Boolean).join(T.inField)}</div>
              {(edu.gpa || edu.honors) && <div style={{ fontSize: "9.5px", color: "#888" }}>{[edu.gpa && `${T.gpa}: ${edu.gpa}`, edu.honors].filter(Boolean).join(" · ")}</div>}
            </div>
          ))}
        </>)}

        {groups.length > 0 && (<>
          <Sec title={T.skills} />
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {groups.map((g, i) => (
              <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                {g.split(",").map(s => s.trim()).filter(Boolean).map((s, j) => (
                  <span key={j} style={{ background: "#ebeffa", color: "#1a4a9f", fontSize: "9.5px", padding: "2px 8px", borderRadius: "12px", fontWeight: "600" }}>{s}</span>
                ))}
              </div>
            ))}
          </div>
        </>)}

        {cv.projects.some(p => p.name) && (<>
          <Sec title={T.projects} />
          {cv.projects.filter(p => p.name).map(p => (
            <div key={p.id} style={{ marginBottom: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontWeight: "700", fontSize: "11px", color: "#1a4a9f" }}>{p.name}</span>
                {p.link && <span style={{ fontSize: "9.5px", color: "#888" }}>{p.link}</span>}
              </div>
              {p.desc && <div style={{ color: "#444", marginTop: "1px" }}>{p.desc}</div>}
              {p.tech && <div style={{ fontSize: "9.5px", color: "#888" }}>{T.tech}: {p.tech}</div>}
            </div>
          ))}
        </>)}

        {(cv.certifications.some(c => c.name) || cv.languages.some(l => l.lang)) && (<>
          <Sec title={T.certsLangs} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div>
              {cv.certifications.filter(c => c.name).map(c => (
                <div key={c.id} style={{ marginBottom: "3px" }}>
                  <span style={{ fontWeight: "600" }}>{c.name}</span>
                  {(c.issuer || c.year) && <span style={{ color: "#888", fontSize: "9.5px" }}> · {[c.issuer, c.year].filter(Boolean).join(", ")}</span>}
                </div>
              ))}
            </div>
            <div>
              {cv.languages.filter(l => l.lang).map(l => (
                <div key={l.id} style={{ marginBottom: "3px" }}>
                  <span style={{ fontWeight: "600" }}>{l.lang}</span>
                  <span style={{ color: "#888", fontSize: "9.5px" }}> — {levelLabel(l.level, lang)}</span>
                </div>
              ))}
            </div>
          </div>
        </>)}
      </div>
    </div>
  );
}

// ─── Template: Clean ─────────────────────────────────────────────────────────
function CleanTemplate({ cv, lang }: { cv: CV; lang: CvLang }) {
  const T = CV_TEXT[lang];
  const ar = lang === "ar";
  const ls = (v: string) => (ar ? "normal" : v); // letter-spacing breaks Arabic joining
  const name   = [cv.firstName, cv.lastName].filter(Boolean).join(" ") || T.yourName;
  const groups = cv.skillGroups.split("|").map(g => g.trim()).filter(Boolean);

  return (
    <div style={{ fontFamily: ar ? AR_FONT : "'Helvetica Neue',Arial,sans-serif", color: "#2d2d2d", fontSize: "10.5px", lineHeight: "1.5", padding: "36px 40px" }}>
      <div style={{ marginBottom: "16px" }}>
        <div style={{ fontSize: "28px", fontWeight: "300", letterSpacing: ls("-0.5px"), color: "#111" }}>
          <b style={{ fontWeight: "700" }}>{cv.firstName}</b> {cv.lastName || ""}
        </div>
        {cv.title && <div style={{ fontSize: "12px", color: "#888", marginTop: "2px" }}>{cv.title}</div>}
        <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", marginTop: "8px", fontSize: "9.5px", color: "#666" }}>
          {cv.email    && <span>{cv.email}</span>}
          {cv.phone    && <span>{cv.phone}</span>}
          {cv.location && <span>{cv.location}</span>}
          {cv.linkedin && <span>{cv.linkedin}</span>}
          {cv.github   && <span>{cv.github}</span>}
          {cv.website  && <span>{cv.website}</span>}
        </div>
        <div style={{ height: "2px", background: "#e5e7eb", marginTop: "14px", borderRadius: "1px" }} />
      </div>

      {cv.summary && (
        <div style={{ marginBottom: "14px" }}>
          <p style={{ color: "#555", margin: 0, lineHeight: "1.6" }}>{cv.summary}</p>
        </div>
      )}

      {cv.experiences.some(e => e.company || e.role) && (
        <div style={{ marginBottom: "14px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "8px" }}>{T.experience}</div>
          {cv.experiences.filter(e => e.company || e.role).map(exp => (
            <div key={exp.id} style={{ display: "grid", gridTemplateColumns: "1fr 3fr", gap: "8px", marginBottom: "10px" }}>
              <div style={{ color: "#888", fontSize: "9.5px", paddingTop: "1px" }}>
                <div style={{ whiteSpace: "nowrap" }}>{[exp.start, exp.current ? T.present : exp.end].filter(Boolean).join("–")}</div>
                {exp.location && <div style={{ marginTop: "2px" }}>{exp.location}</div>}
              </div>
              <div>
                <div style={{ fontWeight: "700", fontSize: "11px" }}>{exp.role}</div>
                {exp.company && <div style={{ color: "#555", marginTop: "1px" }}>{exp.company}</div>}
                {exp.bullets.filter(b => b).length > 0 && (
                  <ul style={{ margin: "4px 0 0 0", paddingInlineStart: "14px" }}>
                    {exp.bullets.filter(b => b).map((b, i) => <li key={i} style={{ color: "#444", marginBottom: "2px" }}>{b}</li>)}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {cv.educations.some(e => e.school || e.degree) && (
        <div style={{ marginBottom: "14px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "8px" }}>{T.education}</div>
          {cv.educations.filter(e => e.school || e.degree).map(edu => (
            <div key={edu.id} style={{ display: "grid", gridTemplateColumns: "1fr 3fr", gap: "8px", marginBottom: "8px" }}>
              <div style={{ color: "#888", fontSize: "9.5px", paddingTop: "1px", whiteSpace: "nowrap" }}>{edu.graduation}</div>
              <div>
                <div style={{ fontWeight: "700", fontSize: "11px" }}>{edu.school}</div>
                <div style={{ color: "#555" }}>{[edu.degree, edu.field].filter(Boolean).join(T.inField)}</div>
                {(edu.gpa || edu.honors) && <div style={{ fontSize: "9.5px", color: "#888" }}>{[edu.gpa && `${T.gpa}: ${edu.gpa}`, edu.honors].filter(Boolean).join(" · ")}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {groups.length > 0 && (
        <div style={{ marginBottom: "14px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "8px" }}>{T.skills}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            {groups.map((g, i) => <div key={i} style={{ color: "#444" }}>{g}</div>)}
          </div>
        </div>
      )}

      {cv.projects.some(p => p.name) && (
        <div style={{ marginBottom: "14px" }}>
          <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "8px" }}>{T.projects}</div>
          {cv.projects.filter(p => p.name).map(p => (
            <div key={p.id} style={{ display: "grid", gridTemplateColumns: "1fr 3fr", gap: "8px", marginBottom: "8px" }}>
              {p.link ? <div style={{ color: "#888", fontSize: "9.5px", paddingTop: "1px" }}>{p.link}</div> : <div />}
              <div>
                <div style={{ fontWeight: "700", fontSize: "11px" }}>{p.name}</div>
                {p.desc && <div style={{ color: "#555" }}>{p.desc}</div>}
                {p.tech && <div style={{ fontSize: "9.5px", color: "#888" }}>{p.tech}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
        {cv.certifications.some(c => c.name) && (
          <div style={{ flex: 1, minWidth: "160px" }}>
            <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "6px" }}>{T.certifications}</div>
            {cv.certifications.filter(c => c.name).map(c => (
              <div key={c.id} style={{ marginBottom: "3px", color: "#444" }}>{c.name}{c.year ? ` (${c.year})` : ""}</div>
            ))}
          </div>
        )}
        {cv.languages.some(l => l.lang) && (
          <div style={{ flex: 1, minWidth: "120px" }}>
            <div style={{ fontSize: "10px", fontWeight: "700", color: "#888", letterSpacing: ls("2px"), textTransform: "uppercase", marginBottom: "6px" }}>{T.languages}</div>
            {cv.languages.filter(l => l.lang).map(l => (
              <div key={l.id} style={{ marginBottom: "3px", color: "#444" }}>{l.lang} — {levelLabel(l.level, lang)}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Template: Bold ──────────────────────────────────────────────────────────
function BoldTemplate({ cv, lang }: { cv: CV; lang: CvLang }) {
  const T = CV_TEXT[lang];
  const ar = lang === "ar";
  const ls = (v: string) => (ar ? "normal" : v); // letter-spacing breaks Arabic joining
  const name   = [cv.firstName, cv.lastName].filter(Boolean).join(" ") || T.yourName;
  const groups = cv.skillGroups.split("|").map(g => g.trim()).filter(Boolean);
  const SIDEBAR = "#1a2d5a";

  return (
    <div style={{ fontFamily: ar ? AR_FONT : "'Segoe UI',Arial,sans-serif", fontSize: "10px", lineHeight: "1.45", display: "grid", gridTemplateColumns: "200px 1fr", minHeight: "100%" }}>
      {/* Sidebar */}
      <div style={{ background: SIDEBAR, color: "white", padding: "28px 18px" }}>
        <div style={{ marginBottom: "20px" }}>
          <div style={{ fontSize: "18px", fontWeight: "800", lineHeight: "1.2", marginBottom: "4px" }}>
            <div>{cv.firstName || T.your}</div>
            <div style={{ color: "#E8A020" }}>{cv.lastName || T.name}</div>
          </div>
          {cv.title && <div style={{ fontSize: "9.5px", opacity: 0.8, lineHeight: "1.4", marginTop: "4px" }}>{cv.title}</div>}
        </div>

        {/* Contact */}
        <div style={{ marginBottom: "18px" }}>
          <div style={{ fontSize: "9px", fontWeight: "700", letterSpacing: ls("1.5px"), textTransform: "uppercase", color: "#E8A020", marginBottom: "7px" }}>{T.contact}</div>
          {[cv.email, cv.phone, cv.location, cv.linkedin, cv.github, cv.website].filter(Boolean).map((c, i) => (
            <div key={i} style={{ fontSize: "9px", opacity: 0.85, marginBottom: "4px", wordBreak: "break-all" }}>{c}</div>
          ))}
        </div>

        {/* Skills */}
        {groups.length > 0 && (
          <div style={{ marginBottom: "18px" }}>
            <div style={{ fontSize: "9px", fontWeight: "700", letterSpacing: ls("1.5px"), textTransform: "uppercase", color: "#E8A020", marginBottom: "7px" }}>{T.skills}</div>
            {groups.map((g, i) => (
              <div key={i} style={{ marginBottom: "6px" }}>
                {g.split(",").map(s => s.trim()).filter(Boolean).map((s, j) => (
                  <span key={j} style={{ display: "inline-block", background: "rgba(255,255,255,0.15)", fontSize: "8.5px", padding: "2px 6px", borderRadius: "3px", margin: "1px 2px 1px 0" }}>{s}</span>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Languages */}
        {cv.languages.some(l => l.lang) && (
          <div style={{ marginBottom: "18px" }}>
            <div style={{ fontSize: "9px", fontWeight: "700", letterSpacing: ls("1.5px"), textTransform: "uppercase", color: "#E8A020", marginBottom: "7px" }}>{T.languages}</div>
            {cv.languages.filter(l => l.lang).map(l => (
              <div key={l.id} style={{ fontSize: "9px", opacity: 0.85, marginBottom: "4px" }}>
                <div style={{ fontWeight: "600" }}>{l.lang}</div>
                <div style={{ opacity: 0.7, fontSize: "8.5px" }}>{levelLabel(l.level, lang)}</div>
              </div>
            ))}
          </div>
        )}

        {/* Certifications */}
        {cv.certifications.some(c => c.name) && (
          <div>
            <div style={{ fontSize: "9px", fontWeight: "700", letterSpacing: ls("1.5px"), textTransform: "uppercase", color: "#E8A020", marginBottom: "7px" }}>{T.certifications}</div>
            {cv.certifications.filter(c => c.name).map(c => (
              <div key={c.id} style={{ fontSize: "9px", opacity: 0.85, marginBottom: "5px" }}>
                <div style={{ fontWeight: "600" }}>{c.name}</div>
                {(c.issuer || c.year) && <div style={{ opacity: 0.7, fontSize: "8.5px" }}>{[c.issuer, c.year].filter(Boolean).join(" · ")}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main */}
      <div style={{ padding: "28px 26px", color: "#2d2d2d" }}>
        {cv.summary && (
          <div style={{ marginBottom: "16px", paddingBottom: "14px", borderBottom: "1px solid #e5e7eb" }}>
            <p style={{ margin: 0, color: "#555", lineHeight: "1.6" }}>{cv.summary}</p>
          </div>
        )}

        {cv.experiences.some(e => e.company || e.role) && (
          <div style={{ marginBottom: "14px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: "800", textTransform: "uppercase", letterSpacing: ls("1px"), color: SIDEBAR, marginBottom: "8px", paddingBottom: "4px", borderBottom: `2px solid ${SIDEBAR}` }}>{T.experience}</div>
            {cv.experiences.filter(e => e.company || e.role).map(exp => (
              <div key={exp.id} style={{ marginBottom: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontWeight: "700", fontSize: "11px" }}>{exp.role}</span>
                  <span style={{ fontSize: "9px", color: "#888", flexShrink: 0 }}>{[exp.start, exp.current ? T.present : exp.end].filter(Boolean).join(" – ")}</span>
                </div>
                <div style={{ color: "#1a4a9f", fontWeight: "600", fontSize: "10px" }}>{exp.company}{exp.location ? ` · ${exp.location}` : ""}</div>
                {exp.bullets.filter(b => b).length > 0 && (
                  <ul style={{ margin: "4px 0 0 0", paddingInlineStart: "14px" }}>
                    {exp.bullets.filter(b => b).map((b, i) => <li key={i} style={{ color: "#444", marginBottom: "2px" }}>{b}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}

        {cv.educations.some(e => e.school || e.degree) && (
          <div style={{ marginBottom: "14px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: "800", textTransform: "uppercase", letterSpacing: ls("1px"), color: SIDEBAR, marginBottom: "8px", paddingBottom: "4px", borderBottom: `2px solid ${SIDEBAR}` }}>{T.education}</div>
            {cv.educations.filter(e => e.school || e.degree).map(edu => (
              <div key={edu.id} style={{ marginBottom: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: "700", fontSize: "11px" }}>{edu.school}</span>
                  <span style={{ fontSize: "9px", color: "#888", flexShrink: 0 }}>{edu.graduation}</span>
                </div>
                <div style={{ color: "#555" }}>{[edu.degree, edu.field].filter(Boolean).join(T.inField)}</div>
                {(edu.gpa || edu.honors) && <div style={{ fontSize: "9.5px", color: "#888" }}>{[edu.gpa && `${T.gpa}: ${edu.gpa}`, edu.honors].filter(Boolean).join(" · ")}</div>}
              </div>
            ))}
          </div>
        )}

        {cv.projects.some(p => p.name) && (
          <div>
            <div style={{ fontSize: "10.5px", fontWeight: "800", textTransform: "uppercase", letterSpacing: ls("1px"), color: SIDEBAR, marginBottom: "8px", paddingBottom: "4px", borderBottom: `2px solid ${SIDEBAR}` }}>{T.projects}</div>
            {cv.projects.filter(p => p.name).map(p => (
              <div key={p.id} style={{ marginBottom: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: "700", fontSize: "11px" }}>{p.name}</span>
                  {p.link && <span style={{ fontSize: "9px", color: "#888" }}>{p.link}</span>}
                </div>
                {p.desc && <div style={{ color: "#555", marginTop: "1px" }}>{p.desc}</div>}
                {p.tech && <div style={{ fontSize: "9.5px", color: "#888", fontStyle: "italic" }}>{p.tech}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── CVPreview wrapper ────────────────────────────────────────────────────────
function CVPreview({ cv, template, lang }: { cv: CV; template: Template; lang: CvLang }) {
  // dir + lang travel with the clone into the print portal, so the PDF is RTL too.
  return (
    <div id="cv-preview" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} style={{ background: "white", textAlign: lang === "ar" ? "right" : "left" }}>
      {template === "harvard" && <HarvardTemplate cv={cv} lang={lang} />}
      {template === "modern"  && <ModernTemplate  cv={cv} lang={lang} />}
      {template === "clean"   && <CleanTemplate   cv={cv} lang={lang} />}
      {template === "bold"    && <BoldTemplate     cv={cv} lang={lang} />}
    </div>
  );
}

// ─── Robust PDF export ────────────────────────────────────────────────────────
// Clones the preview into a top-level portal so:
//   • parent overflow/sticky/transform contexts don't leak into the print
//   • the fixed-position chrome quirk that repeats content on every page goes away
//   • the preview's natural height is honored (no forced 900px blanks)
function exportCVPdf() {
  if (typeof window === "undefined") return;
  const source = document.getElementById("cv-preview");
  if (!source) { window.print(); return; }

  // Build the portal once per print invocation
  const portalId = "cv-print-portal";
  document.getElementById(portalId)?.remove();
  const portal = document.createElement("div");
  portal.id = portalId;

  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  clone.style.width = "210mm";
  clone.style.minHeight = "auto";
  clone.style.margin = "0";
  clone.style.boxShadow = "none";
  clone.style.borderRadius = "0";

  portal.appendChild(clone);
  document.body.appendChild(portal);

  const cleanup = () => {
    portal.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);

  // Give the browser one frame to paint the portal before invoking print
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}

// ─── AI Improve Button ────────────────────────────────────────────────────────
function AIImproveBtn({ field, text, onImproved, label = "AI Improve", title = "Improve with AI" }: { field: string; text: string; onImproved: (t: string) => void; label?: string; title?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  async function improve() {
    if (!text.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res  = await fetch("/api/improve-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, text }),
      });
      const data = await res.json();
      if (data.result) onImproved(data.result);
      else setError(data.error || "Error");
    } catch {
      setError("AI not available");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-1">
      <button onClick={improve} disabled={loading || !text.trim()}
        title={title}
        className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
        {loading ? <span className="animate-spin">⟳</span> : "✨"} {label}
      </button>
      {error && <span className="text-xs text-red-500">{error}</span>}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CVBuilderPage() {
  const { locale } = useI18n();
  const [cvLang, setCvLang]   = useState<CvLang>(locale === "ar" ? "ar" : "en");
  const F = UI[cvLang];
  const dir = cvLang === "ar" ? "rtl" : "ltr";
  const fd = dir; // direction of free-text inputs
  const [cv, setCV]           = useState<CV>(EMPTY_CV);
  const [tab, setTab]         = useState<TabKey>("personal");
  const [template, setTmpl]   = useState<Template>("modern");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const set = (field: keyof CV, val: unknown) => setCV(p => ({ ...p, [field]: val } as CV));

  // Experience helpers
  const setExp  = (i: number, f: string, v: unknown) => {
    const a = [...cv.experiences]; a[i] = { ...a[i], [f]: v } as Exp; set("experiences", a);
  };
  const setBullet = (ei: number, bi: number, v: string) => {
    const a = cv.experiences.map((e, idx) => {
      if (idx !== ei) return e;
      const bullets = [...e.bullets]; bullets[bi] = v; return { ...e, bullets };
    });
    set("experiences", a);
  };
  const addBullet = (ei: number) => {
    const a = cv.experiences.map((e, idx) => idx !== ei ? e : { ...e, bullets: [...e.bullets, ""] });
    set("experiences", a);
  };
  const delBullet = (ei: number, bi: number) => {
    const a = cv.experiences.map((e, idx) => idx !== ei ? e : { ...e, bullets: e.bullets.filter((_, j) => j !== bi) });
    set("experiences", a);
  };
  const addExp  = () => set("experiences", [...cv.experiences, { id: uid(), company: "", role: "", location: "", start: "", end: "", current: false, bullets: ["", "", ""] }]);
  const delExp  = (i: number) => set("experiences", cv.experiences.filter((_, j) => j !== i));

  // Education helpers
  const setEdu  = (i: number, f: string, v: string) => {
    const a = [...cv.educations]; a[i] = { ...a[i], [f]: v } as Edu; set("educations", a);
  };
  const addEdu  = () => set("educations", [...cv.educations, { id: uid(), school: "", degree: "", field: "", graduation: "", gpa: "", honors: "" }]);
  const delEdu  = (i: number) => set("educations", cv.educations.filter((_, j) => j !== i));

  // Language helpers
  const setLang = (i: number, f: string, v: string) => {
    const a = [...cv.languages]; a[i] = { ...a[i], [f]: v } as Lang; set("languages", a);
  };
  const addLang = () => set("languages", [...cv.languages, { id: uid(), lang: "", level: "Fluent" }]);
  const delLang = (i: number) => set("languages", cv.languages.filter((_, j) => j !== i));

  // Cert helpers
  const setCert = (i: number, f: string, v: string) => {
    const a = [...cv.certifications]; a[i] = { ...a[i], [f]: v } as Cert; set("certifications", a);
  };
  const addCert = () => set("certifications", [...cv.certifications, { id: uid(), name: "", issuer: "", year: "" }]);
  const delCert = (i: number) => set("certifications", cv.certifications.filter((_, j) => j !== i));

  // Project helpers
  const setProj = (i: number, f: string, v: string) => {
    const a = [...cv.projects]; a[i] = { ...a[i], [f]: v } as Proj; set("projects", a);
  };
  const addProj = () => set("projects", [...cv.projects, { id: uid(), name: "", desc: "", tech: "", link: "" }]);
  const delProj = (i: number) => set("projects", cv.projects.filter((_, j) => j !== i));

  const inp  = "w-full border border-line rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all bg-surface";
  const lbl  = "block text-xs font-semibold text-text-sub mb-1";
  const card = "bg-surface rounded-xl border border-line shadow-sm p-5";

  const TEMPLATES: { id: Template; label: string; desc: string }[] = [
    { id: "harvard", label: "Harvard", desc: F.tplHarvard },
    { id: "modern",  label: "Modern",  desc: F.tplModern },
    { id: "clean",   label: "Clean",   desc: F.tplClean },
    { id: "bold",    label: "Bold",    desc: F.tplBold },
  ];

  const TABS: { id: TabKey; label: string }[] = [
    { id: "personal",    label: F.tabPersonal },
    { id: "experience",  label: F.tabExperience },
    { id: "education",   label: F.tabEducation },
    { id: "skills",      label: F.tabSkills },
    { id: "projects",    label: F.tabProjects },
  ];

  return (
    <div className="min-h-screen bg-bg" dir={dir}>
      {/* Print CSS (dangerouslySetInnerHTML so ">" is not escaped → no hydration mismatch) */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page { size: A4; margin: 0; }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
          }
          /* Hide everything except the print portal */
          body > *:not(#cv-print-portal) { display: none !important; }
          #cv-print-portal {
            display: block !important;
            position: static !important;
            width: 210mm !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #cv-print-portal * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      ` }} />

      {/* Header */}
      <header className="bg-surface border-b border-line sticky top-0 z-40 shadow-sm">
        <div className="max-w-screen-xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
                <span className="text-white font-extrabold">م</span>
              </div>
              <span className="text-primary font-extrabold text-lg">مسارك</span>
            </Link>
            <span className="text-gray-300">›</span>
            <Link href="/tools" className="text-text-sub text-sm hover:text-primary">{F.crumbTools}</Link>
            <span className="text-gray-300">›</span>
            <span className="text-primary text-sm font-semibold">{F.crumbBuilder}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setCV(cvLang === "ar" ? SAMPLE_CV_AR : SAMPLE_CV)}
              className="text-sm border border-line px-3 py-1.5 rounded-lg hover:border-primary text-text-sub hover:text-primary transition-all">
              {F.sample}
            </button>
            <button onClick={() => setCV(EMPTY_CV)}
              className="text-sm border border-line px-3 py-1.5 rounded-lg hover:border-red-300 text-text-sub hover:text-red-500 transition-all">
              {F.clear}
            </button>
            <button onClick={exportCVPdf}
              className="btn-primary text-sm px-5 py-2 rounded-lg flex items-center gap-2">
              {F.export}
            </button>
          </div>
        </div>
      </header>

      {/* SEO: visually hidden H1 for crawlers — CV Builder is a "use client" interactive page */}
      <h1 className="sr-only">منشئ السيرة الذاتية | مسارك</h1>

      <div className="max-w-screen-xl mx-auto px-4 py-6">
        {/* CV language switch — drives the form and the exported PDF */}
        <div className="flex items-center gap-2 mb-4 flex-wrap" role="radiogroup" aria-label={F.cvLang}>
          <span className="text-sm font-bold text-text-sub">{F.cvLang}</span>
          {([["ar", "العربية"], ["en", "English"]] as [CvLang, string][]).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={cvLang === id} onClick={() => setCvLang(id)}
              className={`px-4 py-1.5 rounded-xl text-sm font-bold border-2 transition-all ${
                cvLang === id ? "border-primary bg-primary text-white" : "border-line text-text-sub hover:border-primary bg-surface"
              }`}>
              {label}
            </button>
          ))}
        </div>

        {/* Template selector */}
        <div className="flex items-center gap-3 mb-5 flex-wrap">
          <span className="text-sm font-bold text-text-sub">{F.tplLabel}</span>
          {TEMPLATES.map(tpl => (
            <button key={tpl.id} onClick={() => setTmpl(tpl.id)}
              className={`px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all flex flex-col items-center gap-0.5 ${
                template === tpl.id ? "border-primary bg-primary text-white" : "border-line text-text-sub hover:border-primary bg-surface"
              }`}>
              <span>{tpl.label}</span>
              <span className={`text-xs font-normal ${template === tpl.id ? "text-white/70" : "text-text-sub/70"}`}>{tpl.desc}</span>
            </button>
          ))}
        </div>

        <div className="grid xl:grid-cols-2 gap-6">
          {/* ── LEFT: Form ── */}
          <div className="space-y-4">
            {/* Tab bar */}
            <div className="flex gap-1 bg-surface rounded-xl p-1 border border-line shadow-sm overflow-x-auto">
              {TABS.map(tb => (
                <button key={tb.id} onClick={() => setTab(tb.id)}
                  className={`flex-1 py-2 px-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                    tab === tb.id ? "bg-primary text-white shadow-sm" : "text-text-sub hover:text-primary"
                  }`}>{tb.label}</button>
              ))}
            </div>

            {/* ── PERSONAL ── */}
            {tab === "personal" && (
              <div className={card}>
                <h3 className="font-bold text-primary mb-4">{F.personalInfo}</h3>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div><label className={lbl}>{F.firstName}</label>
                    <input className={inp} value={cv.firstName} onChange={e => set("firstName", e.target.value)} placeholder={F.ph.first} dir={fd} /></div>
                  <div><label className={lbl}>{F.lastName}</label>
                    <input className={inp} value={cv.lastName} onChange={e => set("lastName", e.target.value)} placeholder={F.ph.last} dir={fd} /></div>
                </div>
                <div className="mb-3"><label className={lbl}>{F.proTitle}</label>
                  <input className={inp} value={cv.title} onChange={e => set("title", e.target.value)} placeholder={F.ph.title} dir={fd} /></div>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div><label className={lbl}>{F.email}</label>
                    <input className={inp} value={cv.email} onChange={e => set("email", e.target.value)} placeholder="name@email.com" dir="ltr" /></div>
                  <div><label className={lbl}>{F.phone}</label>
                    <input className={inp} value={cv.phone} onChange={e => set("phone", e.target.value)} placeholder="+___ ___ ___ ___" dir="ltr" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div><label className={lbl}>{F.location}</label>
                    <input className={inp} value={cv.location} onChange={e => set("location", e.target.value)} placeholder={F.ph.location} dir={fd} /></div>
                  <div><label className={lbl}>LinkedIn</label>
                    <input className={inp} value={cv.linkedin} onChange={e => set("linkedin", e.target.value)} placeholder="linkedin.com/in/..." dir="ltr" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div><label className={lbl}>GitHub</label>
                    <input className={inp} value={cv.github} onChange={e => set("github", e.target.value)} placeholder="github.com/..." dir="ltr" /></div>
                  <div><label className={lbl}>{F.website}</label>
                    <input className={inp} value={cv.website} onChange={e => set("website", e.target.value)} placeholder="yoursite.com" dir="ltr" /></div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className={lbl + " mb-0"}>{F.proSummary}</label>
                    <AIImproveBtn label={F.aiImprove} title={F.aiTitle} field="summary" text={cv.summary} onImproved={t => set("summary", t)} />
                  </div>
                  <textarea className={inp + " resize-none"} rows={4} dir={fd}
                    value={cv.summary} onChange={e => set("summary", e.target.value)}
                    placeholder={F.ph.summary} />
                  <p className="text-xs text-text-sub mt-1">{F.writeIn}</p>
                </div>
              </div>
            )}

            {/* ── EXPERIENCE ── */}
            {tab === "experience" && (
              <div className="space-y-4">
                {cv.experiences.map((exp, ei) => (
                  <div key={exp.id} className={card + " relative"}>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-bold text-primary">{F.experienceN}{ei + 1}</span>
                      {cv.experiences.length > 1 && (
                        <button onClick={() => delExp(ei)} className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50">{F.remove}</button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <div><label className={lbl}>{F.company}</label>
                        <input className={inp} dir={fd} value={exp.company} onChange={e => setExp(ei, "company", e.target.value)} placeholder={F.ph.company} /></div>
                      <div><label className={lbl}>{F.jobTitle}</label>
                        <input className={inp} dir={fd} value={exp.role} onChange={e => setExp(ei, "role", e.target.value)} placeholder={F.ph.role} /></div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                      <div><label className={lbl}>{F.location}</label>
                        <input className={inp} dir={fd} value={exp.location} onChange={e => setExp(ei, "location", e.target.value)} placeholder={F.ph.location} /></div>
                      <div><label className={lbl}>{F.startDate}</label>
                        <input className={inp} dir={fd} value={exp.start} onChange={e => setExp(ei, "start", e.target.value)} placeholder={F.ph.start} /></div>
                      <div>
                        <label className={lbl}>{F.endDate}</label>
                        <div className="relative">
                          <input className={inp} dir={fd} value={exp.current ? CV_TEXT[cvLang].present : exp.end}
                            disabled={exp.current}
                            onChange={e => setExp(ei, "end", e.target.value)} placeholder={F.ph.end} />
                        </div>
                        <label className="flex items-center gap-1.5 mt-1 cursor-pointer">
                          <input type="checkbox" checked={exp.current} onChange={e => setExp(ei, "current", e.target.checked)} />
                          <span className="text-xs text-text-sub">{F.current}</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className={lbl + " mb-0"}>{F.bullets}</label>
                        <AIImproveBtn label={F.aiImprove} title={F.aiTitle} field="bullets"
                          text={exp.bullets.filter(b=>b).join("\n")}
                          onImproved={t => {
                            const lines = t.split("\n").filter(Boolean);
                            const a = [...cv.experiences]; a[ei] = { ...a[ei], bullets: lines }; set("experiences", a);
                          }} />
                      </div>
                      <p className="text-xs text-text-sub mb-2">{F.bulletsTip}</p>
                      {exp.bullets.map((b, bi) => (
                        <div key={bi} className="flex gap-1 mb-2">
                          <span className="text-text-sub mt-2 text-xs">▸</span>
                          <textarea className={inp + " resize-none flex-1"} rows={2} dir={fd}
                            value={b} onChange={e => setBullet(ei, bi, e.target.value)}
                            placeholder={F.ph.bullet} />
                          {exp.bullets.length > 1 && (
                            <button onClick={() => delBullet(ei, bi)} className="text-red-400 text-xs px-1 hover:bg-red-50 rounded self-start mt-1">✕</button>
                          )}
                        </div>
                      ))}
                      <button onClick={() => addBullet(ei)} className="text-xs text-primary hover:underline mt-1">{F.addBullet}</button>
                    </div>
                  </div>
                ))}
                <button onClick={addExp}
                  className="w-full border-2 border-dashed border-primary/30 text-primary/70 rounded-xl py-3 text-sm font-semibold hover:border-primary hover:text-primary transition-all bg-surface">
                  {F.addExperience}
                </button>
              </div>
            )}

            {/* ── EDUCATION ── */}
            {tab === "education" && (
              <div className="space-y-4">
                {cv.educations.map((edu, i) => (
                  <div key={edu.id} className={card}>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-bold text-primary">{F.educationN}{i + 1}</span>
                      {cv.educations.length > 1 && (
                        <button onClick={() => delEdu(i)} className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50">{F.remove}</button>
                      )}
                    </div>
                    <div className="mb-3">
                      <label className={lbl}>{F.school}</label>
                      <input className={inp} dir={fd} value={edu.school} onChange={e => setEdu(i, "school", e.target.value)} placeholder={F.ph.school} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                      <div><label className={lbl}>{F.degree}</label>
                        <input className={inp} dir={fd} value={edu.degree} onChange={e => setEdu(i, "degree", e.target.value)} placeholder={F.ph.degree} /></div>
                      <div><label className={lbl}>{F.field}</label>
                        <input className={inp} dir={fd} value={edu.field} onChange={e => setEdu(i, "field", e.target.value)} placeholder={F.ph.field} /></div>
                      <div><label className={lbl}>{F.graduation}</label>
                        <input className={inp} dir={fd} value={edu.graduation} onChange={e => setEdu(i, "graduation", e.target.value)} placeholder={F.ph.graduation} /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className={lbl}>{F.gpaOpt}</label>
                        <input className={inp} dir="ltr" value={edu.gpa} onChange={e => setEdu(i, "gpa", e.target.value)} placeholder="3.8 / 4.0" /></div>
                      <div><label className={lbl}>{F.honors}</label>
                        <input className={inp} dir={fd} value={edu.honors} onChange={e => setEdu(i, "honors", e.target.value)} placeholder={F.ph.honors} /></div>
                    </div>
                  </div>
                ))}
                <button onClick={addEdu}
                  className="w-full border-2 border-dashed border-primary/30 text-primary/70 rounded-xl py-3 text-sm font-semibold hover:border-primary hover:text-primary transition-all bg-surface">
                  {F.addEducation}
                </button>
              </div>
            )}

            {/* ── SKILLS ── */}
            {tab === "skills" && (
              <div className="space-y-4">
                <div className={card}>
                  <h3 className="font-bold text-primary mb-1">{F.techSkills}</h3>
                  <p className="text-xs text-text-sub mb-3">{F.skillsTip}</p>
                  <textarea className={inp + " resize-none"} rows={4} dir={fd}
                    value={cv.skillGroups} onChange={e => set("skillGroups", e.target.value)}
                    placeholder={F.ph.skills} />
                </div>

                <div className={card}>
                  <h3 className="font-bold text-primary mb-4">{F.languages}</h3>
                  {cv.languages.map((lang, i) => (
                    <div key={lang.id} className="flex gap-2 mb-2 items-center">
                      <input className={inp + " flex-1"} dir={fd} value={lang.lang} onChange={e => setLang(i, "lang", e.target.value)} placeholder={F.ph.lang} />
                      <select className={inp + " w-36"} value={lang.level} onChange={e => setLang(i, "level", e.target.value)}>
                        {LANG_LEVELS.map(l => <option key={l} value={l}>{levelLabel(l, cvLang)}</option>)}
                      </select>
                      {cv.languages.length > 1 && (
                        <button onClick={() => delLang(i)} className="text-red-400 text-xs px-1.5 hover:bg-red-50 rounded">✕</button>
                      )}
                    </div>
                  ))}
                  <button onClick={addLang} className="text-xs text-primary hover:underline mt-1">{F.addLanguage}</button>
                </div>

                <div className={card}>
                  <h3 className="font-bold text-primary mb-4">{F.certifications}</h3>
                  {cv.certifications.map((cert, i) => (
                    <div key={cert.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2 items-start">
                      <input className={inp} dir={fd} value={cert.name} onChange={e => setCert(i, "name", e.target.value)} placeholder={F.ph.cert} />
                      <input className={inp} dir={fd} value={cert.issuer} onChange={e => setCert(i, "issuer", e.target.value)} placeholder={F.ph.issuer} />
                      <div className="flex gap-1">
                        <input className={inp + " flex-1"} dir="ltr" value={cert.year} onChange={e => setCert(i, "year", e.target.value)} placeholder="2024" />
                        {cv.certifications.length > 1 && (
                          <button onClick={() => delCert(i)} className="text-red-400 text-xs px-1.5 hover:bg-red-50 rounded">✕</button>
                        )}
                      </div>
                    </div>
                  ))}
                  <button onClick={addCert} className="text-xs text-primary hover:underline mt-1">{F.addCert}</button>
                </div>
              </div>
            )}

            {/* ── PROJECTS ── */}
            {tab === "projects" && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-700">
                  💡 <b>{F.proTip}</b> {F.projTip}
                </div>
                {cv.projects.map((proj, i) => (
                  <div key={proj.id} className={card}>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-bold text-primary">{F.projectN}{i + 1}</span>
                      {cv.projects.length > 1 && (
                        <button onClick={() => delProj(i)} className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50">{F.remove}</button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <div><label className={lbl}>{F.projName}</label>
                        <input className={inp} dir={fd} value={proj.name} onChange={e => setProj(i, "name", e.target.value)} placeholder={F.ph.projName} /></div>
                      <div><label className={lbl}>{F.projLink}</label>
                        <input className={inp} dir="ltr" value={proj.link} onChange={e => setProj(i, "link", e.target.value)} placeholder="github.com/user/project" /></div>
                    </div>
                    <div className="mb-3">
                      <div className="flex items-center justify-between mb-1">
                        <label className={lbl + " mb-0"}>{F.projDesc}</label>
                        <AIImproveBtn label={F.aiImprove} title={F.aiTitle} field="project"
                          text={proj.desc}
                          onImproved={t => { const a = [...cv.projects]; a[i] = { ...a[i], desc: t }; set("projects", a); }} />
                      </div>
                      <textarea className={inp + " resize-none"} rows={2} dir={fd}
                        value={proj.desc} onChange={e => setProj(i, "desc", e.target.value)}
                        placeholder={F.ph.projDesc} />
                    </div>
                    <div><label className={lbl}>{F.projTech}</label>
                      <input className={inp} dir={fd} value={proj.tech} onChange={e => setProj(i, "tech", e.target.value)} placeholder={F.ph.projTech} /></div>
                  </div>
                ))}
                <button onClick={addProj}
                  className="w-full border-2 border-dashed border-primary/30 text-primary/70 rounded-xl py-3 text-sm font-semibold hover:border-primary hover:text-primary transition-all bg-surface">
                  {F.addProject}
                </button>
              </div>
            )}
          </div>

          {/* ── RIGHT: Live Preview ── */}
          <div className="xl:sticky xl:top-24 xl:h-[calc(100vh-120px)] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-text-sub">{F.preview}</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-sub">{F.previewNote}</span>
                <button onClick={exportCVPdf}
                  className="btn-primary text-xs px-4 py-2 rounded-lg flex items-center gap-1.5">
                  {F.export}
                </button>
              </div>
            </div>
            <div className="bg-surface shadow-2xl rounded-xl overflow-hidden border border-line">
              <CVPreview cv={cv} template={template} lang={cvLang} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

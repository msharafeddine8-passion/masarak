// src/app/vocational/data.ts
// Shared vocational data — used by listing AND detail pages

export type VocationalTrack = {
  id: string;
  code: string;
  name: string;
  duration: string;
  level: "LT" | "BT" | "TS" | "licence";
  sector: string;
  desc: string;
  subjects: string[];
  salaryLB: string;
  salaryGulf: string;
  demand: "عالٍ جداً" | "عالٍ" | "متوسط" | "منخفض";
  uniEquiv?: string;
  emoji: string;
};

export type Institute = {
  id: number;
  name: string;
  region: string;
  type: "رسمي" | "خاص" | "مهني";
  specialties: string[];
  website?: string;
  emoji: string;
};

export const TRACKS: VocationalTrack[] = [
  // ── الكهرباء والإلكترونيات ────────────────────────────────────────────────
  { id:"lt-elec",  code:"LT",  name:"إجازة فنية (LT) — كهرباء",          duration:"بعد TS — المدة تحتاج تأكيداً", level:"LT",     sector:"كهرباء",           desc:"تأهيل في تمديدات كهربائية، تركيب وصيانة الأجهزة المنزلية والصناعية.",                               subjects:["كهرباء تطبيقية","دوائر كهربائية","أتمتة أساسية","سلامة كهربائية"],          salaryLB:"900–1300$",  salaryGulf:"1800–2800$",  demand:"عالٍ جداً",  uniEquiv:"قبول مشروط في بعض برامج LAU/UL", emoji:"⚡" },
  { id:"bt-elec",  code:"BT",  name:"بكالوريا تقنية — كهرباء",    duration:"3 سنوات (بعد الشهادة المتوسطة)", level:"BT",     sector:"كهرباء",           desc:"تعمّق في الدوائر الكهربائية والتحكم والصيانة الصناعية.",                                             subjects:["إلكترونيات تطبيقية","أتمتة صناعية","برمجة PLC","قياسات"],                    salaryLB:"1100–1800$", salaryGulf:"2200–3500$",  demand:"عالٍ جداً",  uniEquiv:"قبول في برامج هندسة UL وLAU", emoji:"🔌" },
  { id:"ts-elec",  code:"TS",  name:"تقني سامٍ — إلكترونيات",      duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",level:"TS",     sector:"كهرباء",           desc:"الدرجة التقنية العليا في مجال الإلكترونيات والبرمجيات المضمّنة.",                                      subjects:["ميكروكونترولر","برمجة C++","أنظمة تضمين","اتصالات"],                         salaryLB:"1700–2400$", salaryGulf:"3000–5000$",  demand:"عالٍ جداً",  uniEquiv:"معادلة سنة جامعية أولى", emoji:"💻" },
  // ── ميكانيك ──────────────────────────────────────────────────────────────
  { id:"lt-mec",   code:"LT",  name:"إجازة فنية (LT) — ميكانيك السيارات",      duration:"بعد TS — المدة تحتاج تأكيداً",          level:"LT",     sector:"ميكانيك",          desc:"صيانة وإصلاح السيارات، قراءة رسومات هندسية، تشخيص الأعطال.",                                          subjects:["محركات احتراق","ناقل الحركة","فرامل","تشخيص إلكتروني"],                      salaryLB:"800–1300$",  salaryGulf:"1600–2500$",  demand:"عالٍ",       uniEquiv:undefined, emoji:"🔧" },
  { id:"bt-mec",   code:"BT",  name:"بكالوريا تقنية — ميكانيك صناعي",duration:"3 سنوات (بعد الشهادة المتوسطة)",       level:"BT",     sector:"ميكانيك",          desc:"تقنيات التصنيع الصناعي، مخاريط CNC، الضخ والهيدروليك.",                                               subjects:["CNC","هيدروليك","ميكانيك طاقة","رسم تقني"],                                  salaryLB:"1100–1700$", salaryGulf:"2000–3200$",  demand:"عالٍ",       uniEquiv:"معادلة UL كلية هندسة", emoji:"⚙️" },
  // ── بناء وتشييد ──────────────────────────────────────────────────────────
  { id:"bt-civil", code:"BT",  name:"بكالوريا تقنية — بناء",        duration:"3 سنوات (بعد الشهادة المتوسطة)",         level:"BT",     sector:"بناء وعمارة",      desc:"تقنيات البناء والخرسانة، الأعمال المدنية، إشراف ميداني.",                                               subjects:["ميكانيك بناء","خرسانة مسلحة","مساحة","رسم هندسي"],                          salaryLB:"1000–1600$",  salaryGulf:"2200–3500$",  demand:"عالٍ",       uniEquiv:"قبول جزئي UL هندسة مدنية", emoji:"🏗️" },
  { id:"ts-civil", code:"TS",  name:"تقني سامٍ — هندسة مدنية",      duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",level:"TS",     sector:"بناء وعمارة",      desc:"الإشراف الكامل على المشاريع الإنشائية، إدارة الموقع والتصميم.",                                         subjects:["تصميم هيكلي","إدارة مشاريع","AutoCAD","تشييد متقدم"],                        salaryLB:"1600–2400$", salaryGulf:"3200–5000$",  demand:"عالٍ جداً",  uniEquiv:"معادلة سنة أولى NDU/UOB", emoji:"🏛️" },
  // ── تكنولوجيا المعلومات ───────────────────────────────────────────────────
  { id:"bt-it",    code:"BT",  name:"بكالوريا تقنية — معلوماتية",   duration:"3 سنوات (بعد الشهادة المتوسطة)",         level:"BT",     sector:"تكنولوجيا المعلومات",desc:"برمجة، تطوير مواقع، شبكات كمبيوتر، قواعد بيانات.",                                                  subjects:["Python","Java","شبكات","SQL","HTML/CSS"],                                    salaryLB:"1200–2000$", salaryGulf:"2800–4500$",  demand:"عالٍ جداً",  uniEquiv:"قبول LAU/LIU علوم حاسوب", emoji:"💻" },
  { id:"ts-it",    code:"TS",  name:"تقني سامٍ — علوم الحاسوب",     duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",level:"TS",     sector:"تكنولوجيا المعلومات",desc:"تطوير برمجيات متقدمة، أمن المعلومات، ذكاء اصطناعي.",                                                 subjects:["Web Dev","Cybersecurity","AI أساسيات","DevOps","Cloud"],                     salaryLB:"1800–3000$", salaryGulf:"3800–5500$",  demand:"عالٍ جداً",  uniEquiv:"معادلة سنتين AUB/LAU", emoji:"🖥️" },
  // ── تمريض وصحة ───────────────────────────────────────────────────────────
  { id:"bt-nurs",  code:"BT",  name:"بكالوريا تقنية — مساعد تمريض", duration:"3 سنوات (بعد الشهادة المتوسطة)",        level:"BT",     sector:"صحة وطب",          desc:"رعاية المرضى، تطبيق الحقن والعلاجات، دعم الفرق الطبية.",                                               subjects:["تشريح","تمريض طبي","رعاية مرضى","أخلاقيات طبية"],                           salaryLB:"700–1200$",  salaryGulf:"1600–2800$",  demand:"عالٍ جداً",  uniEquiv:"قبول مشروط كليات تمريض", emoji:"🏥" },
  { id:"ts-nurs",  code:"TS",  name:"تقني سامٍ — تمريض",            duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",         level:"TS",     sector:"صحة وطب",          desc:"ممرض مؤهل يعمل في المشافي والعيادات، تخطيط رعاية صحية.",                                               subjects:["تمريض طبي-جراحي","أطفال","توليد","طوارئ","إدارة"],                          salaryLB:"1300–2000$", salaryGulf:"2800–4500$",  demand:"عالٍ جداً",  uniEquiv:"معادلة AUB/LAU تمريض", emoji:"💉" },
  // ── فندقة وسياحة ──────────────────────────────────────────────────────────
  { id:"bt-hotel", code:"BT",  name:"بكالوريا تقنية — فندقة",       duration:"3 سنوات (بعد الشهادة المتوسطة)",         level:"BT",     sector:"فندقة وسياحة",     desc:"إدارة الفنادق، الطهي الاحترافي، خدمة الضيوف.",                                                         subjects:["إدارة فندقية","طهي فرنسي","خدمة عملاء","محاسبة فندقية"],                    salaryLB:"800–1400$",  salaryGulf:"1600–3000$",  demand:"متوسط",      uniEquiv:"قبول كليات فندقة", emoji:"🏨" },
  // ── محاسبة وأعمال ─────────────────────────────────────────────────────────
  { id:"ts-biz",   code:"TS",  name:"تقني سامٍ — محاسبة وإدارة",    duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",level:"TS",     sector:"أعمال ومال",       desc:"محاسبة متقدمة، إدارة مالية، مراجعة حسابات.",                                                           subjects:["محاسبة مالية","ضرائب","Excel/ERP","إدارة مشاريع"],                           salaryLB:"1100–1800$", salaryGulf:"2200–3800$",  demand:"عالٍ",       uniEquiv:"معادلة سنة ESA/AUB أعمال", emoji:"📊" },
  // ── تصميم وفنون ───────────────────────────────────────────────────────────
  { id:"ts-design",code:"TS",  name:"تقني سامٍ — تصميم غرافيكي",    duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",         level:"TS",     sector:"إعلام وتصميم",     desc:"تصميم الجرافيك، هوية بصرية، تصوير، ونشر رقمي.",                                                        subjects:["Photoshop","Illustrator","InDesign","Branding","Motion"],                    salaryLB:"900–1700$",  salaryGulf:"1600–3000$",  demand:"متوسط",      uniEquiv:"قبول ALBA/USEK فنون", emoji:"🎨" },
  // ── تبريد وطاقة ──────────────────────────────────────────────────────────
  { id:"bt-hvac",  code:"BT",  name:"بكالوريا تقنية — تبريد وتكييف", duration:"3 سنوات (بعد الشهادة المتوسطة)",        level:"BT",     sector:"ميكانيك",          desc:"تركيب وصيانة أجهزة التبريد والتكييف المنزلية والتجارية والصناعية. من أكثر المهن طلباً في لبنان.",        subjects:["دوائر التبريد","ضواغط","أنظمة VRF","كهرباء تطبيقية"],                       salaryLB:"1000–1700$", salaryGulf:"2000–3500$",  demand:"عالٍ جداً",  uniEquiv:undefined, emoji:"❄️" },
  { id:"bt-solar", code:"BT",  name:"بكالوريا تقنية — طاقة شمسية",  duration:"3 سنوات (بعد الشهادة المتوسطة)",         level:"BT",     sector:"كهرباء",           desc:"تصميم وتركيب أنظمة الطاقة الشمسية الكهروضوئية — قطاع متفجر النمو في لبنان والخليج.",                    subjects:["أنظمة PV","محولات عاكسة","بطاريات","شبكات كهربائية"],                       salaryLB:"1000–1800$", salaryGulf:"2000–3800$",  demand:"عالٍ جداً",  uniEquiv:"قبول مشروط هندسة UL", emoji:"☀️" },
  // ── تجميل ─────────────────────────────────────────────────────────────────
  { id:"bt-beauty",code:"BT",  name:"بكالوريا تقنية — تجميل وعناية", duration:"3 سنوات (بعد الشهادة المتوسطة)",        level:"BT",     sector:"تجميل وصحة",       desc:"قص شعر، تلوين، عناية بالبشرة والأظافر، مكياج احترافي، إدارة صالون.",                                    subjects:["تصفيف الشعر","كيمياء مستحضرات","عناية بالبشرة","إدارة صالون"],              salaryLB:"700–1400$",  salaryGulf:"1500–2800$",  demand:"عالٍ",       uniEquiv:undefined, emoji:"💅" },
  // ── طهي احترافي ───────────────────────────────────────────────────────────
  { id:"ts-culinary",code:"TS",name:"تقني سامٍ — طهي احترافي",      duration:"بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً",         level:"TS",     sector:"فندقة وسياحة",     desc:"فنون الطهي الاحترافي، المطبخ الشرقي والغربي، إدارة المطاعم وسلامة الغذاء.",                               subjects:["فنون الطهي","باتيسري","إدارة مطعم","سلامة غذائية","تكاليف"],               salaryLB:"900–1600$",  salaryGulf:"1800–3200$",  demand:"عالٍ",       uniEquiv:"قبول كليات فندقة وسياحة", emoji:"👨‍🍳" },
];

export const INSTITUTES: Institute[] = [
  { id:1, name:"المعهد التقني العالي — منطقة الشيّاح",  region:"بيروت",     type:"رسمي",  specialties:["كهرباء","إلكترونيات","ميكانيك"], emoji:"🏭" },
  { id:2, name:"المعهد التقني — طرابلس",                 region:"الشمال",    type:"رسمي",  specialties:["CNC","هيدروليك","بناء"],          emoji:"🏗️" },
  { id:3, name:"معهد الفنون والمهن — صيدا",              region:"الجنوب",    type:"رسمي",  specialties:["نجارة","حدادة","فندقة"],           emoji:"🔨" },
  { id:4, name:"مدرسة سان جوزيف المهنية — الكسليك",     region:"جبل لبنان", type:"خاص",   specialties:["إلكترونيات","برمجة","شبكات"],     emoji:"💻" },
  { id:5, name:"معهد AUST التكنولوجي",                   region:"بيروت",     type:"خاص",   specialties:["تكنولوجيا معلومات","شبكات","أمن"], emoji:"🖥️" },
  { id:6, name:"المعهد التقني — زحلة",                    region:"البقاع",    type:"رسمي",  specialties:["كهرباء","بناء","تبريد"],           emoji:"❄️" },
  { id:7, name:"معهد INCI للتمريض",                      region:"بيروت",     type:"خاص",   specialties:["تمريض","صحة","مختبرات"],           emoji:"🏥" },
  { id:8, name:"المعهد اللبناني للفندقة (LTI)",          region:"بيروت",     type:"خاص",   specialties:["فندقة","طهي","سياحة"],             emoji:"🍽️" },
  { id:9, name:"معهد الفنون التطبيقية — الحمرا",         region:"بيروت",     type:"خاص",   specialties:["تصميم غرافيكي","تصوير","فنون"],    emoji:"🎨" },
  { id:10,name:"المعهد التقني — النبطية",                 region:"الجنوب",    type:"رسمي",  specialties:["كهرباء","ميكانيك","حاسوب"],        emoji:"⚙️" },
];

export function getTrackById(id: string): VocationalTrack | undefined {
  return TRACKS.find((t) => t.id === id);
}

export function getInstituteById(id: number): Institute | undefined {
  return INSTITUTES.find((i) => i.id === id);
}

// Study plans for the demo university. Course codes are prefixed with Z9 when stored.
// A prerequisite always sits in an earlier term of the same program plan.

const CODE = 'Z9';

const FACULTIES = [
  ['UNI', 'المتطلبات الجامعية', 'University Requirements'],
  ['ENG', 'كلية الهندسة', 'Faculty of Engineering'],
  ['CCS', 'كلية علوم الحاسب', 'Faculty of Computer Science'],
  ['BUS', 'كلية إدارة الأعمال', 'Faculty of Business'],
  ['PHR', 'كلية الصيدلة', 'Faculty of Pharmacy'],
  ['DNT', 'كلية طب الأسنان', 'Faculty of Dentistry'],
  ['MCM', 'كلية الإعلام', 'Faculty of Mass Communication'],
  ['LNG', 'كلية اللغات والترجمة', 'Faculty of Languages and Translation'],
];

const DEPARTMENTS = [
  ['GEN', 'UNI', 'المتطلبات العامة', 'General Requirements'],
  ['MTH', 'ENG', 'الرياضيات', 'Mathematics'],
  ['PHY', 'ENG', 'الفيزياء', 'Physics'],
  ['CHM', 'ENG', 'الكيمياء', 'Chemistry'],
  ['CSE', 'ENG', 'هندسة الحاسبات والنظم', 'Computer and Systems Engineering'],
  ['ECE', 'ENG', 'هندسة الإلكترونيات والاتصالات', 'Electronics and Communications Engineering'],
  ['EPC', 'ENG', 'هندسة القوى الكهربية', 'Electrical Power Engineering'],
  ['CBE', 'ENG', 'الهندسة المدنية', 'Civil Engineering'],
  ['MEP', 'ENG', 'هندسة القوى الميكانيكية', 'Mechanical Power Engineering'],
  ['ARC', 'ENG', 'الهندسة المعمارية', 'Architecture'],
  ['CS', 'CCS', 'علوم الحاسب', 'Computer Science'],
  ['IS', 'CCS', 'نظم المعلومات', 'Information Systems'],
  ['BUS', 'BUS', 'أساسيات إدارة الأعمال', 'Business Fundamentals'],
  ['ACC', 'BUS', 'المحاسبة', 'Accounting'],
  ['MKT', 'BUS', 'التسويق', 'Marketing'],
  ['FIN', 'BUS', 'التمويل', 'Finance'],
  ['PHR', 'PHR', 'الصيدلة', 'Pharmacy'],
  ['DNT', 'DNT', 'طب الأسنان', 'Dentistry'],
  ['MCM', 'MCM', 'الإعلام العام', 'Mass Communication Core'],
  ['JRN', 'MCM', 'الصحافة', 'Journalism'],
  ['PRC', 'MCM', 'العلاقات العامة', 'Public Relations'],
  ['RTV', 'MCM', 'الإذاعة والتلفزيون', 'Radio and Television'],
  ['ENL', 'LNG', 'اللغة الإنجليزية', 'English Language'],
  ['TRN', 'LNG', 'الترجمة', 'Translation'],
];

const PROGRAMS = [
  ['CSE', 'ENG', 'CSE', 5, 'بكالوريوس هندسة الحاسبات والنظم', 'BSc Computer and Systems Engineering', 'per_credit', 1850],
  ['ECE', 'ENG', 'ECE', 5, 'بكالوريوس هندسة الإلكترونيات والاتصالات', 'BSc Electronics and Communications', 'per_credit', 1850],
  ['EPC', 'ENG', 'EPC', 5, 'بكالوريوس هندسة القوى الكهربية', 'BSc Electrical Power Engineering', 'per_credit', 1850],
  ['CBE', 'ENG', 'CBE', 5, 'بكالوريوس الهندسة المدنية', 'BSc Civil Engineering', 'per_credit', 1800],
  ['MEP', 'ENG', 'MEP', 5, 'بكالوريوس هندسة القوى الميكانيكية', 'BSc Mechanical Power Engineering', 'per_credit', 1800],
  ['ARC', 'ENG', 'ARC', 5, 'بكالوريوس الهندسة المعمارية', 'BSc Architecture', 'per_credit', 1900],
  ['CS', 'CCS', 'CS', 4, 'بكالوريوس علوم الحاسب', 'BSc Computer Science', 'per_credit', 1700],
  ['IS', 'CCS', 'IS', 4, 'بكالوريوس نظم المعلومات', 'BSc Information Systems', 'per_credit', 1650],
  ['ACC', 'BUS', 'ACC', 4, 'بكالوريوس المحاسبة', 'BSc Accounting', 'per_credit', 1450],
  ['MKT', 'BUS', 'MKT', 4, 'بكالوريوس التسويق', 'BSc Marketing', 'per_credit', 1400],
  ['FIN', 'BUS', 'FIN', 4, 'بكالوريوس التمويل', 'BSc Finance', 'per_credit', 1450],
  ['PHR', 'PHR', 'PHR', 5, 'بكالوريوس الصيدلة', 'BSc Pharmacy', 'per_credit', 2600],
  ['DNT', 'DNT', 'DNT', 5, 'بكالوريوس طب الأسنان', 'BSc Dentistry', 'per_credit', 2900],
  ['JRN', 'MCM', 'JRN', 4, 'بكالوريوس الصحافة', 'BA Journalism', 'per_credit', 1350],
  ['PRC', 'MCM', 'PRC', 4, 'بكالوريوس العلاقات العامة', 'BA Public Relations', 'per_credit', 1350],
  ['RTV', 'MCM', 'RTV', 4, 'بكالوريوس الإذاعة والتلفزيون', 'BA Radio and Television', 'per_credit', 1400],
  ['ENL', 'LNG', 'ENL', 4, 'بكالوريوس اللغة الإنجليزية', 'BA English Language', 'per_credit', 1200],
  ['TRN', 'LNG', 'TRN', 4, 'بكالوريوس الترجمة', 'BA Translation', 'flat', 28000],
];

function parse(dept, block) {
  return block.trim().split('\n').filter((line) => line.trim()).map((line, index) => {
    const [en, ar, credits, lab, kind] = line.split('|').map((part) => part.trim());
    const level = Math.floor(index / 5);
    const num = (level + 1) * 100 + (index % 5) + 1;
    return {
      dept,
      num,
      code: `${CODE}${dept}${num}`,
      en,
      ar,
      cr: Number(credits),
      lab: Number(lab) ? 1 : 0,
      kind: kind || 'required',
    };
  });
}

const BLOCKS = {
  GEN: parse('GEN', `
English Language I | اللغة الإنجليزية 1 | 2 | 0
English Language II | اللغة الإنجليزية 2 | 2 | 0
Arabic Language | اللغة العربية | 2 | 0
Human Rights | حقوق الإنسان | 2 | 0
Scientific Thinking | التفكير العلمي | 2 | 0
Professional Ethics | أخلاقيات المهنة | 2 | 0
Entrepreneurship | ريادة الأعمال | 2 | 0
Modern Egyptian History | تاريخ مصر الحديث | 2 | 0
`),
  MTH: parse('MTH', `
Calculus I | تفاضل وتكامل 1 | 3 | 0
Calculus II | تفاضل وتكامل 2 | 3 | 0
Linear Algebra | الجبر الخطي | 3 | 0
Discrete Mathematics | الرياضيات المتقطعة | 3 | 0
Differential Equations | المعادلات التفاضلية | 3 | 0
Probability and Statistics | الاحتمالات والإحصاء | 3 | 0
Numerical Methods | الطرق العددية | 3 | 0
Engineering Mathematics | الرياضيات الهندسية | 3 | 0
`),
  PHY: parse('PHY', `
Physics I | فيزياء 1 | 3 | 0
Physics I Lab | معمل فيزياء 1 | 1 | 1
Physics II | فيزياء 2 | 3 | 0
Physics II Lab | معمل فيزياء 2 | 1 | 1
`),
  CHM: parse('CHM', `
General Chemistry | الكيمياء العامة | 3 | 0
General Chemistry Lab | معمل الكيمياء العامة | 1 | 1
Organic Chemistry | الكيمياء العضوية | 3 | 0
Analytical Chemistry | الكيمياء التحليلية | 3 | 1
`),
  CSE: parse('CSE', `
Introduction to Programming | مقدمة في البرمجة | 3 | 1
Object-Oriented Programming | البرمجة الكائنية | 3 | 1
Data Structures | هياكل البيانات | 3 | 1
Digital Logic | المنطق الرقمي | 3 | 1
Computer Organization | تنظيم الحاسب | 3 | 0
Algorithms | تحليل وتصميم الخوارزميات | 3 | 0
Database Systems | نظم قواعد البيانات | 3 | 1
Operating Systems | نظم التشغيل | 3 | 1
Computer Networks | شبكات الحاسب | 3 | 1
Software Engineering | هندسة البرمجيات | 3 | 0
Web Engineering | هندسة الويب | 3 | 1
Artificial Intelligence | الذكاء الاصطناعي | 3 | 1
Machine Learning | تعلم الآلة | 3 | 1
Information Security | أمن المعلومات | 3 | 0
Compilers | المترجمات | 3 | 0
Distributed Systems | النظم الموزعة | 3 | 0
Embedded Systems | النظم المدمجة | 3 | 1
Computer Graphics | الرسوم بالحاسب | 3 | 1 | elective
Cloud Computing | الحوسبة السحابية | 3 | 0 | elective
Human-Computer Interaction | تفاعل الإنسان والحاسب | 3 | 0 | elective
Mobile Engineering | هندسة تطبيقات المحمول | 3 | 1 | elective
Graduation Project | مشروع التخرج | 4 | 1 | project
`),
  ECE: parse('ECE', `
Electric Circuits | الدوائر الكهربية | 3 | 1
Electronic Circuits | الدوائر الإلكترونية | 3 | 1
Signals and Systems | الإشارات والنظم | 3 | 0
Electromagnetics | الكهرومغناطيسية | 3 | 0
Digital Logic Design | تصميم المنطق الرقمي | 3 | 1
Analog Communications | الاتصالات التناظرية | 3 | 1
Digital Communications | الاتصالات الرقمية | 3 | 1
Control Systems | نظم التحكم | 3 | 1
Microprocessors | المعالجات الدقيقة | 3 | 1
Digital Signal Processing | معالجة الإشارات الرقمية | 3 | 1
Communication Networks | شبكات الاتصالات | 3 | 0
VLSI Design | تصميم الدوائر المتكاملة | 3 | 1
Antennas and Propagation | الهوائيات والانتشار | 3 | 0
Microwave Engineering | هندسة الموجات الدقيقة | 3 | 1
Optical Communications | الاتصالات الضوئية | 3 | 0 | elective
Wireless Networks | الشبكات اللاسلكية | 3 | 0 | elective
Graduation Project | مشروع التخرج | 4 | 1 | project
`),
  EPC: parse('EPC', `
Electrical Machines | الآلات الكهربية | 3 | 1
Power Systems I | نظم القوى 1 | 3 | 0
Power Electronics | إلكترونيات القوى | 3 | 1
Electric Drives | الجر الكهربي | 3 | 1
Power Systems II | نظم القوى 2 | 3 | 0
High Voltage Engineering | هندسة الجهد العالي | 3 | 1
Power System Protection | وقاية نظم القوى | 3 | 0
Renewable Energy Systems | نظم الطاقة المتجددة | 3 | 0
Power System Analysis | تحليل نظم القوى | 3 | 0
Smart Grids | الشبكات الذكية | 3 | 0 | elective
Electric Power Project | مشروع القوى الكهربية | 4 | 1 | project
`),
  CBE: parse('CBE', `
Engineering Mechanics | ميكانيكا هندسية | 3 | 0
Surveying | المساحة | 3 | 1
Strength of Materials | مقاومة المواد | 3 | 1
Fluid Mechanics | ميكانيكا الموائع | 3 | 1
Structural Analysis | تحليل المنشآت | 3 | 0
Reinforced Concrete I | الخرسانة المسلحة 1 | 3 | 0
Soil Mechanics | ميكانيكا التربة | 3 | 1
Hydraulics | الهيدروليكا | 3 | 1
Steel Design | المنشآت المعدنية | 3 | 0
Transportation Engineering | هندسة النقل | 3 | 0
Environmental Engineering | الهندسة البيئية | 3 | 0
Construction Management | إدارة التشييد | 3 | 0 | elective
Civil Engineering Project | مشروع الهندسة المدنية | 4 | 0 | project
`),
  MEP: parse('MEP', `
Engineering Drawing | الرسم الهندسي | 2 | 1
Thermodynamics | الديناميكا الحرارية | 3 | 0
Fluid Mechanics | ميكانيكا الموائع | 3 | 1
Heat Transfer | انتقال الحرارة | 3 | 0
Manufacturing Processes | عمليات التصنيع | 3 | 1
Internal Combustion Engines | محركات الاحتراق الداخلي | 3 | 1
Refrigeration and Air Conditioning | التبريد وتكييف الهواء | 3 | 1
Turbomachinery | الآلات التوربينية | 3 | 0
Power Plants | محطات القوى | 3 | 0
Engineering Materials | مواد هندسية | 3 | 1
Mechanical Vibrations | الاهتزازات الميكانيكية | 3 | 0 | elective
Mechanical Power Project | مشروع القوى الميكانيكية | 4 | 1 | project
`),
  ARC: parse('ARC', `
Architectural Design I | التصميم المعماري 1 | 4 | 1
History of Architecture | تاريخ العمارة | 2 | 0
Building Construction I | الإنشاء المعماري 1 | 3 | 1
Architectural Design II | التصميم المعماري 2 | 4 | 1
Urban Planning | التخطيط العمراني | 3 | 0
Working Drawings | الرسومات التنفيذية | 3 | 1
Environmental Control | التحكم البيئي | 3 | 0
Architectural Design III | التصميم المعماري 3 | 4 | 1
Landscape Architecture | تنسيق المواقع | 2 | 0
Architectural Design IV | التصميم المعماري 4 | 4 | 1
Housing Design | تصميم الإسكان | 3 | 0 | elective
Interior Design | التصميم الداخلي | 3 | 1 | elective
Architecture Graduation Project | مشروع التخرج المعماري | 6 | 1 | project
`),
  CS: parse('CS', `
Introduction to Computer Science | مقدمة في علوم الحاسب | 3 | 1
Programming Fundamentals | أساسيات البرمجة | 3 | 1
Object-Oriented Programming | البرمجة الكائنية | 3 | 1
Data Structures | هياكل البيانات | 3 | 1
Computer Organization | تنظيم الحاسب | 3 | 0
Algorithms | الخوارزميات | 3 | 0
Database Systems | نظم قواعد البيانات | 3 | 1
Operating Systems | نظم التشغيل | 3 | 1
Computer Networks | شبكات الحاسب | 3 | 1
Software Engineering | هندسة البرمجيات | 3 | 0
Web Development | تطوير الويب | 3 | 1
Artificial Intelligence | الذكاء الاصطناعي | 3 | 1
Data Science | علم البيانات | 3 | 1
Information Security | أمن المعلومات | 3 | 0
Mobile Applications | تطبيقات المحمول | 3 | 1 | elective
Cloud Computing | الحوسبة السحابية | 3 | 0 | elective
Computer Graphics | الرسوم بالحاسب | 3 | 1 | elective
Computer Science Project | مشروع علوم الحاسب | 4 | 1 | project
`),
  IS: parse('IS', `
Introduction to Information Systems | مقدمة في نظم المعلومات | 3 | 0
Business Programming | البرمجة للأعمال | 3 | 1
Systems Analysis and Design | تحليل وتصميم النظم | 3 | 0
Enterprise Systems | نظم المؤسسات | 3 | 1
Database Applications | تطبيقات قواعد البيانات | 3 | 1
Business Intelligence | ذكاء الأعمال | 3 | 0
IT Project Management | إدارة مشروعات تقنية المعلومات | 3 | 0
E-Commerce Systems | نظم التجارة الإلكترونية | 3 | 1
Data Governance | حوكمة البيانات | 2 | 0
Information Assurance | ضمان المعلومات | 3 | 0
Digital Transformation | التحول الرقمي | 3 | 0 | elective
Customer Systems | نظم العملاء | 3 | 0 | elective
Information Systems Project | مشروع نظم المعلومات | 4 | 1 | project
`),
  BUS: parse('BUS', `
Principles of Management | مبادئ الإدارة | 3 | 0
Microeconomics | الاقتصاد الجزئي | 3 | 0
Macroeconomics | الاقتصاد الكلي | 3 | 0
Business Statistics | الإحصاء في الأعمال | 3 | 0
Business Law | قانون الأعمال | 3 | 0
Organizational Behavior | السلوك التنظيمي | 3 | 0
Business Communication | الاتصال في الأعمال | 2 | 0
Operations Management | إدارة العمليات | 3 | 0
Business Ethics | أخلاقيات الأعمال | 2 | 0
Strategic Management | الإدارة الاستراتيجية | 3 | 0
International Business | الأعمال الدولية | 3 | 0
Business Research | بحوث الأعمال | 3 | 0
`),
  ACC: parse('ACC', `
Principles of Accounting I | مبادئ المحاسبة 1 | 3 | 0
Principles of Accounting II | مبادئ المحاسبة 2 | 3 | 0
Intermediate Accounting I | المحاسبة المتوسطة 1 | 3 | 0
Intermediate Accounting II | المحاسبة المتوسطة 2 | 3 | 0
Cost Accounting | محاسبة التكاليف | 3 | 0
Managerial Accounting | المحاسبة الإدارية | 3 | 0
Auditing | المراجعة | 3 | 0
Taxation | الضرائب | 3 | 0
Governmental Accounting | المحاسبة الحكومية | 3 | 0
Accounting Information Systems | نظم المعلومات المحاسبية | 3 | 1
Advanced Accounting | المحاسبة المتقدمة | 3 | 0 | elective
Financial Statement Analysis | تحليل القوائم المالية | 3 | 0 | elective
Accounting Project | مشروع المحاسبة | 3 | 0 | project
`),
  MKT: parse('MKT', `
Principles of Marketing | مبادئ التسويق | 3 | 0
Consumer Behavior | سلوك المستهلك | 3 | 0
Marketing Research | بحوث التسويق | 3 | 0
Digital Marketing | التسويق الرقمي | 3 | 1
Brand Management | إدارة العلامات التجارية | 3 | 0
Advertising | الإعلان | 3 | 0
Sales Management | إدارة المبيعات | 3 | 0
Services Marketing | تسويق الخدمات | 3 | 0
Retail Marketing | تسويق التجزئة | 3 | 0 | elective
Marketing Project | مشروع التسويق | 3 | 0 | project
`),
  FIN: parse('FIN', `
Financial Management | الإدارة المالية | 3 | 0
Financial Markets | الأسواق المالية | 3 | 0
Corporate Finance | التمويل المؤسسي | 3 | 0
Investment Analysis | تحليل الاستثمار | 3 | 0
Banking Operations | العمليات المصرفية | 3 | 0
Risk Management | إدارة المخاطر | 3 | 0
International Finance | التمويل الدولي | 3 | 0
Portfolio Management | إدارة المحافظ | 3 | 0 | elective
Islamic Finance | التمويل الإسلامي | 3 | 0 | elective
Finance Project | مشروع التمويل | 3 | 0 | project
`),
  PHR: parse('PHR', `
Introduction to Pharmacy | مقدمة في الصيدلة | 2 | 0
Pharmaceutical Calculations | حسابات صيدلية | 2 | 1
Pharmaceutics I | الصيدلانيات 1 | 3 | 1
Pharmaceutics II | الصيدلانيات 2 | 3 | 1
Pharmacognosy | العقاقير | 3 | 1
Pharmaceutical Microbiology | الميكروبيولوجيا الصيدلية | 3 | 1
Pharmacology I | علم الأدوية 1 | 3 | 0
Pharmacology II | علم الأدوية 2 | 3 | 0
Medicinal Chemistry I | الكيمياء الدوائية 1 | 3 | 1
Medicinal Chemistry II | الكيمياء الدوائية 2 | 3 | 1
Biopharmaceutics | الصيدلة الحيوية | 3 | 0
Pharmacokinetics | حركية الدواء | 3 | 0
Clinical Pharmacy I | الصيدلة الإكلينيكية 1 | 3 | 1
Clinical Pharmacy II | الصيدلة الإكلينيكية 2 | 3 | 1
Toxicology | علم السموم | 2 | 0
Hospital Pharmacy | صيدلة المستشفيات | 2 | 1
Pharmacy Practice | ممارسة الصيدلة | 3 | 1
Community Pharmacy | صيدلة المجتمع | 2 | 0
Pharmaceutical Technology | التكنولوجيا الصيدلية | 3 | 1
Pharmacy Law | تشريعات الصيدلة | 2 | 0
Therapeutics I | العلاجيات 1 | 3 | 0
Therapeutics II | العلاجيات 2 | 3 | 0
Pharmaceutical Biotechnology | التقنية الحيوية الصيدلية | 3 | 1 | elective
Pharmacoeconomics | اقتصاديات الدواء | 2 | 0 | elective
Pharmacy Graduation Project | مشروع التخرج | 4 | 1 | project
`),
  DNT: parse('DNT', `
Dental Anatomy | تشريح الأسنان | 3 | 1
Oral Biology | بيولوجيا الفم | 3 | 1
Dental Materials | مواد الأسنان | 2 | 1
Operative Dentistry I | العلاج التحفظي 1 | 3 | 1
Oral Histology | أنسجة الفم | 2 | 1
Operative Dentistry II | العلاج التحفظي 2 | 3 | 1
Prosthodontics I | الاستعاضة الصناعية 1 | 3 | 1
Endodontics | علاج الجذور | 3 | 1
Periodontics | علاج اللثة | 3 | 1
Oral Radiology | أشعة الفم | 2 | 1
Oral Pathology | أمراض الفم | 3 | 0
Oral Surgery I | جراحة الفم 1 | 3 | 1
Prosthodontics II | الاستعاضة الصناعية 2 | 3 | 1
Orthodontics | تقويم الأسنان | 3 | 1
Pediatric Dentistry | طب أسنان الأطفال | 3 | 1
Oral Surgery II | جراحة الفم 2 | 3 | 1
Fixed Prosthodontics | التركيبات الثابتة | 3 | 1
Dental Public Health | صحة الفم العامة | 2 | 0
Clinical Dentistry I | العيادة الشاملة 1 | 3 | 1
Clinical Dentistry II | العيادة الشاملة 2 | 3 | 1
Implant Dentistry | زراعة الأسنان | 3 | 1 | elective
Aesthetic Dentistry | طب الأسنان التجميلي | 2 | 1 | elective
Dental Practice Management | إدارة العيادة | 2 | 0 | elective
Dentistry Graduation Project | مشروع التخرج | 4 | 1 | project
`),
  MCM: parse('MCM', `
Introduction to Mass Communication | مقدمة في الإعلام | 3 | 0
Media Writing | الكتابة الإعلامية | 3 | 0
Media Ethics | أخلاقيات الإعلام | 2 | 0
Media Law | التشريعات الإعلامية | 3 | 0
Digital Media | الإعلام الرقمي | 3 | 1
Communication Theories | نظريات الاتصال | 3 | 0
Media Research | مناهج البحث الإعلامي | 3 | 0
Visual Communication | الاتصال البصري | 3 | 1
`),
  JRN: parse('JRN', `
News Writing | الكتابة الصحفية | 3 | 0
News Reporting | التغطية الصحفية | 3 | 1
Editing and Layout | التحرير والإخراج | 3 | 1
Feature Writing | فن المقال والريبورتاج | 3 | 0
Investigative Journalism | الصحافة الاستقصائية | 3 | 0
Photojournalism | التصوير الصحفي | 2 | 1
Online Journalism | الصحافة الإلكترونية | 3 | 1
Data Journalism | صحافة البيانات | 3 | 1 | elective
Specialized Journalism | الصحافة المتخصصة | 3 | 0 | elective
Journalism Project | مشروع الصحافة | 3 | 0 | project
`),
  PRC: parse('PRC', `
Introduction to Public Relations | مقدمة في العلاقات العامة | 3 | 0
PR Writing | الكتابة للعلاقات العامة | 3 | 0
Organizational Communication | الاتصال المؤسسي | 3 | 0
Crisis Communication | الاتصال في الأزمات | 3 | 0
Campaign Planning | تخطيط الحملات | 3 | 1
Media Relations | العلاقات مع وسائل الإعلام | 3 | 0
Reputation Management | إدارة السمعة | 3 | 0 | elective
Protocol and Etiquette | البروتوكول والإتيكيت | 2 | 0 | elective
Public Relations Project | مشروع العلاقات العامة | 3 | 0 | project
`),
  RTV: parse('RTV', `
Broadcast Production | الإنتاج الإذاعي والتلفزيوني | 3 | 1
Scriptwriting | كتابة السيناريو | 3 | 0
Camera and Lighting | التصوير والإضاءة | 3 | 1
Sound Design | هندسة الصوت | 2 | 1
Video Editing | المونتاج | 3 | 1
Documentary Production | إنتاج الأفلام الوثائقية | 3 | 1
Television Direction | الإخراج التلفزيوني | 3 | 1 | elective
Radio Programming | البرمجة الإذاعية | 2 | 0 | elective
Broadcast Project | مشروع الإذاعة والتلفزيون | 3 | 1 | project
`),
  ENL: parse('ENL', `
Reading Skills | مهارات القراءة | 3 | 0
Writing Skills | مهارات الكتابة | 3 | 0
English Grammar | قواعد اللغة الإنجليزية | 3 | 0
Listening and Speaking | الاستماع والتحدث | 3 | 1
Introduction to Linguistics | مقدمة في علم اللغة | 3 | 0
Phonetics | الصوتيات | 3 | 1
Academic Writing | الكتابة الأكاديمية | 3 | 0
British Literature | الأدب البريطاني | 3 | 0
American Literature | الأدب الأمريكي | 3 | 0
Syntax | النحو | 3 | 0
Semantics | علم الدلالة | 3 | 0
Discourse Analysis | تحليل الخطاب | 3 | 0
Poetry | الشعر | 2 | 0 | elective
Novel | الرواية | 2 | 0 | elective
World Englishes | تنوعات الإنجليزية العالمية | 3 | 0
Language Teaching | تدريس اللغة | 3 | 0
English Language Project | مشروع اللغة الإنجليزية | 3 | 0 | project
`),
  TRN: parse('TRN', `
Introduction to Translation | مقدمة في الترجمة | 3 | 0
Arabic-English Translation | الترجمة من العربية إلى الإنجليزية | 3 | 0
English-Arabic Translation | الترجمة من الإنجليزية إلى العربية | 3 | 0
Translation Theories | نظريات الترجمة | 3 | 0
Consecutive Interpreting | الترجمة التتابعية | 3 | 1
Sight Translation | الترجمة المنظورة | 3 | 1
Legal Translation | الترجمة القانونية | 3 | 0
Media Translation | الترجمة الإعلامية | 3 | 0
Scientific Translation | الترجمة العلمية | 3 | 0
Literary Translation | الترجمة الأدبية | 3 | 0 | elective
Simultaneous Interpreting | الترجمة الفورية | 3 | 1 | elective
Translation Project | مشروع الترجمة | 3 | 0 | project
`),
};

const MATH_FOR_COMPUTING = ['Calculus I', 'Discrete Mathematics', 'Probability and Statistics', 'Linear Algebra'];
const CS_SHARED_WITH_IS = ['Introduction to Computer Science', 'Programming Fundamentals', 'Data Structures', 'Database Systems', 'Computer Networks', 'Information Security'];
const ENL_SHARED_WITH_TRN = ['Reading Skills', 'Writing Skills', 'English Grammar', 'Academic Writing', 'Introduction to Linguistics', 'Phonetics'];

function byName(dept, names) {
  const rows = BLOCKS[dept];
  return names.map((name) => {
    const found = rows.find((row) => row.en === name);
    if (!found) throw new Error(`Missing course ${dept} / ${name}`);
    return found;
  });
}

function earlyFor(program) {
  const univ = BLOCKS.GEN;
  if (program.faculty === 'ENG') return [...univ, ...BLOCKS.MTH, ...BLOCKS.PHY, ...BLOCKS.CHM];
  if (program.code === 'CS') return [...univ, ...byName('MTH', MATH_FOR_COMPUTING)];
  if (program.code === 'IS') return [...univ, ...byName('MTH', MATH_FOR_COMPUTING), ...byName('CS', CS_SHARED_WITH_IS)];
  if (program.faculty === 'BUS') return [...univ, ...BLOCKS.BUS];
  if (program.code === 'PHR') return [...univ, ...BLOCKS.CHM];
  if (program.code === 'DNT') return [...univ, ...byName('CHM', ['General Chemistry', 'General Chemistry Lab'])];
  if (program.faculty === 'MCM') return [...univ, ...BLOCKS.MCM];
  if (program.code === 'TRN') return [...univ, ...byName('ENL', ENL_SHARED_WITH_TRN)];
  return [...univ];
}

function dedupe(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (seen.has(row.code)) continue;
    seen.add(row.code);
    out.push({ ...row, prereq: [], coreq: [] });
  }
  return out;
}

function layTerms(pool, years) {
  const terms = years * 2;
  const body = pool.slice();
  const project = body.length && body[body.length - 1].kind === 'project' ? body.pop() : null;
  const slots = Array.from({ length: terms }, () => []);
  const base = Math.floor(body.length / terms);
  const extra = body.length % terms;
  let cursor = 0;
  for (let term = 0; term < terms; term += 1) {
    const count = base + (term < extra ? 1 : 0);
    slots[term] = body.slice(cursor, cursor + count);
    cursor += count;
  }
  if (project) slots[terms - 1].push(project);
  pullLabs(slots);
  repairTerms(slots);
  return slots;
}

function repairTerms(slots) {
  for (let guard = 0; guard < 80; guard += 1) {
    const thin = slots.findIndex((slot) => slot.length < 3);
    if (thin < 0) return;
    let donor = -1;
    let fattest = 3;
    for (let index = 0; index < slots.length; index += 1) {
      if (index !== thin && slots[index].length > fattest) {
        fattest = slots[index].length;
        donor = index;
      }
    }
    if (donor < 0) return;
    const moved = donor > thin ? slots[donor].shift() : slots[donor].pop();
    if (thin < donor) slots[thin].push(moved);
    else slots[thin].unshift(moved);
  }
}

function pullLabs(slots) {
  for (let term = 0; term < slots.length; term += 1) {
    for (const course of [...slots[term]]) {
      if (!/ Lab$/.test(course.en)) continue;
      const stem = course.en.replace(/ Lab$/, '');
      const lectureTerm = slots.findIndex((slot) => slot.some((other) => other.code === course.code ? false : other.en === stem && other.dept === course.dept));
      if (lectureTerm >= 0 && lectureTerm !== term) {
        slots[term] = slots[term].filter((other) => other !== course);
        slots[lectureTerm].push(course);
      }
    }
  }
}

function linkPlan(slots) {
  const last = {};
  for (const slot of slots) {
    const earlier = { ...last };
    for (const course of slot) {
      course.prereq = [];
      course.coreq = [];
      const prev = earlier[course.dept];
      if (prev) course.prereq.push(prev);
    }
    for (const course of slot) last[course.dept] = course.code;
  }
  for (const slot of slots) {
    for (const course of slot) {
      if (!/ Lab$/.test(course.en)) continue;
      const stem = course.en.replace(/ Lab$/, '');
      const lecture = slot.find((other) => other.en === stem && other.dept === course.dept);
      if (!lecture) continue;
      if (!course.coreq.includes(lecture.code)) course.coreq.push(lecture.code);
      if (!lecture.coreq.includes(course.code)) lecture.coreq.push(course.code);
    }
  }
  const all = slots.flat();
  const add = (courseName, targetName) => {
    const course = all.find((row) => row.en === courseName);
    const target = all.find((row) => row.en === targetName);
    if (!course || !target) return;
    const courseTerm = slots.findIndex((slot) => slot.includes(course));
    const targetTerm = slots.findIndex((slot) => slot.includes(target));
    if (targetTerm < courseTerm && !course.prereq.includes(target.code)) course.prereq.push(target.code);
  };
  add('Algorithms', 'Discrete Mathematics');
  add('Algorithms', 'Data Structures');
  add('Machine Learning', 'Probability and Statistics');
  add('Database Systems', 'Data Structures');
  add('Operating Systems', 'Data Structures');
  add('Digital Communications', 'Signals and Systems');
  add('Reinforced Concrete I', 'Structural Analysis');
  add('Clinical Pharmacy I', 'Pharmacology I');
  add('Prosthodontics I', 'Dental Anatomy');
  return slots;
}

function buildCatalog() {
  const faculties = FACULTIES.map(([code, name_ar, name_en]) => ({
    code: `${CODE}F${code}`,
    key: code,
    name_ar,
    name_en,
  }));
  const departments = DEPARTMENTS.map(([code, faculty, name_ar, name_en]) => ({
    code: `${CODE}D${code}`,
    key: code,
    faculty: `${CODE}F${faculty}`,
    name_ar,
    name_en,
  }));
  const programs = [];
  const plans = {};
  const requirements = [];
  const courseMap = new Map();

  for (const [code, faculty, dept, years, name_ar, name_en, feeMode, feeAmount] of PROGRAMS) {
    const program = {
      code: `${CODE}P${code}`,
      key: code,
      faculty: `${CODE}F${faculty}`,
      dept: `${CODE}D${dept}`,
      deptKey: dept,
      facultyKey: faculty,
      years,
      name_ar,
      name_en,
      feeMode,
      feeAmount,
    };
    const pool = dedupe([...earlyFor({ ...program, faculty, code }), ...BLOCKS[dept]]);
    let slots = layTerms(pool, years);
    if (slots.length < years * 2) {
      while (slots.length < years * 2) slots.push([]);
    }
    slots = linkPlan(slots);
    plans[program.code] = slots.map((slot) => slot.map((course) => course.code));
    let requiredCredits = 0;
    let electiveAvailable = 0;
    for (const course of slots.flat()) {
      if (!courseMap.has(course.code)) courseMap.set(course.code, course);
      const kind = course.kind === 'project' || course.kind === 'elective' ? course.kind : 'required';
      if (kind === 'elective') electiveAvailable += course.cr;
      else requiredCredits += course.cr;
      requirements.push({
        program: program.code,
        course: course.code,
        kind,
        group: kind === 'elective' ? 'major' : null,
        minCredits: kind === 'elective' ? 6 : null,
      });
    }
    const electiveTarget = Math.min(6, electiveAvailable);
    program.totalCredits = requiredCredits + electiveTarget;
    programs.push(program);
  }

  const electiveCredits = new Map();
  for (const row of requirements) {
    if (row.kind !== 'elective') continue;
    const course = courseMap.get(row.course);
    electiveCredits.set(row.program, (electiveCredits.get(row.program) || 0) + course.cr);
  }
  for (const row of requirements) {
    if (row.kind === 'elective') row.minCredits = Math.min(6, electiveCredits.get(row.program) || 0);
  }

  const courses = [...courseMap.values()].map((course) => ({
    code: course.code,
    dept: `${CODE}D${course.dept}`,
    name_ar: course.ar,
    name_en: course.en,
    description_ar: `يغطي هذا المقرر ${course.ar} ضمن الخطة الدراسية.`,
    description_en: `Covers ${course.en} in the ACU study plan.`,
    credit_hours: course.cr,
    has_practical: course.lab,
    prereq: course.prereq || [],
    coreq: course.coreq || [],
    grade_weights: course.kind === 'project' && !course.lab
      ? JSON.stringify({ coursework: 60, midterm: 0, practical: 0, final_exam: 40 })
      : null,
  }));

  // Prerequisites and corequisites are the union across programs. A link is kept
  // only when every program that teaches the course also teaches the requirement
  // in an earlier term, so a shared course never points at a later term.
  const prereq = mergeLinks(programs, plans, requirements, 'prereq');
  const coreq = mergeLinks(programs, plans, requirements, 'coreq');
  for (const course of courses) {
    course.prereq = prereq.get(course.code) || [];
    course.coreq = coreq.get(course.code) || [];
  }

  return { faculties, departments, programs, courses, requirements, plans };
}

function mergeLinks(programs, plans, requirements, field) {
  const termOf = new Map();
  for (const program of programs) {
    plans[program.code].forEach((slot, term) => {
      for (const code of slot) {
        if (!termOf.has(code)) termOf.set(code, new Map());
        termOf.get(code).set(program.code, term);
      }
    });
  }
  const coursePrograms = new Map();
  for (const row of requirements) {
    if (!coursePrograms.has(row.course)) coursePrograms.set(row.course, new Set());
    coursePrograms.get(row.course).add(row.program);
  }
  const blockRows = Object.values(BLOCKS).flat();
  const byCode = new Map(blockRows.map((row) => [row.code, row]));
  const proposed = new Map();
  for (const program of programs) {
    const slots = plans[program.code];
    const local = linkPlan(slots.map((slot) => slot.map((code) => ({ ...byCode.get(code), prereq: [], coreq: [] }))));
    local.forEach((slot) => {
      for (const course of slot) {
        if (!proposed.has(course.code)) proposed.set(course.code, { prereq: new Map(), coreq: new Map() });
        const bag = proposed.get(course.code);
        for (const other of course[field] || []) {
          bag[field].set(other, (bag[field].get(other) || 0) + 1);
        }
      }
    });
  }
  const kept = new Map();
  for (const [code, bag] of proposed) {
    const owners = coursePrograms.get(code) || new Set();
    const accepted = [];
    for (const [other, count] of bag[field]) {
      if (count < owners.size) continue;
      const alwaysEarlier = [...owners].every((programCode) => {
        const left = termOf.get(code).get(programCode);
        const right = termOf.get(other) && termOf.get(other).get(programCode);
        if (field === 'coreq') return right != null && right === left;
        return right != null && right < left;
      });
      if (alwaysEarlier) accepted.push(other);
    }
    kept.set(code, accepted);
  }
  return kept;
}

module.exports = { buildCatalog, CODE };

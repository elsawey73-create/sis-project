const MALE_AR = ['أحمد', 'محمد', 'محمود', 'يوسف', 'عمر', 'علي', 'حسن', 'خالد', 'إبراهيم', 'مصطفى', 'كريم', 'ياسر', 'طارق', 'وليد', 'هشام', 'عادل', 'رامي', 'شريف', 'حسام', 'أمير', 'بلال', 'زياد', 'فادي', 'نبيل', 'سامي', 'طه', 'مروان', 'باسل', 'إيهاب', 'سيف'];
const FEMALE_AR = ['فاطمة', 'مريم', 'نور', 'سارة', 'منى', 'هدى', 'ليلى', 'ياسمين', 'آلاء', 'دينا', 'رنا', 'سلمى', 'ندى', 'هبة', 'إيمان', 'أميرة', 'شيماء', 'إسراء', 'ملك', 'جنى', 'لينا', 'فرح', 'حنان', 'سمر', 'ريم', 'بسمة', 'دعاء', 'منة', 'هاجر', 'آية'];
const MALE_EN = ['Ahmed', 'Mohamed', 'Mahmoud', 'Youssef', 'Omar', 'Ali', 'Hassan', 'Khaled', 'Ibrahim', 'Mostafa', 'Karim', 'Yasser', 'Tarek', 'Walid', 'Hesham', 'Adel', 'Rami', 'Sherif', 'Hossam', 'Amir', 'Belal', 'Ziad', 'Fadi', 'Nabil', 'Sami', 'Taha', 'Marwan', 'Bassel', 'Ehab', 'Seif'];
const FEMALE_EN = ['Fatma', 'Mariam', 'Nour', 'Sara', 'Mona', 'Hoda', 'Laila', 'Yasmin', 'Alaa', 'Dina', 'Rana', 'Salma', 'Nada', 'Heba', 'Eman', 'Amira', 'Shaimaa', 'Esraa', 'Malak', 'Jana', 'Lina', 'Farah', 'Hanan', 'Samar', 'Reem', 'Basma', 'Doaa', 'Menna', 'Hagar', 'Aya'];
const FATHER_AR = ['محمد', 'أحمد', 'محمود', 'حسن', 'علي', 'إبراهيم', 'عبد الرحمن', 'سعيد', 'فؤاد', 'حسين', 'عبد العزيز', 'طارق', 'سمير', 'جمال', 'صلاح'];
const FATHER_EN = ['Mohamed', 'Ahmed', 'Mahmoud', 'Hassan', 'Ali', 'Ibrahim', 'Abdelrahman', 'Saeed', 'Fouad', 'Hussein', 'Abdelaziz', 'Tarek', 'Samir', 'Gamal', 'Salah'];
const FAMILY_AR = ['الشافعي', 'عبد الرحمن', 'حسن', 'إبراهيم', 'محمود', 'علي', 'فؤاد', 'منصور', 'قاسم', 'رضوان', 'حمدي', 'غنيم', 'بدر', 'شحاتة', 'عثمان', 'سالم', 'نصار', 'خليل', 'زكي', 'عامر', 'صبري', 'فهمي', 'جاد', 'المصري', 'عبد المجيد'];
const FAMILY_EN = ['Elshafei', 'Abdelrahman', 'Hassan', 'Ibrahim', 'Mahmoud', 'Ali', 'Fouad', 'Mansour', 'Kassem', 'Radwan', 'Hamdy', 'Ghoneim', 'Badr', 'Shehata', 'Othman', 'Salem', 'Nassar', 'Khalil', 'Zaki', 'Amer', 'Sabry', 'Fahmy', 'Gad', 'Elmasry', 'Abdelmeguid'];

function person(rng, index) {
  const female = index % 2 === 1;
  const first = rng.int(0, (female ? FEMALE_AR : MALE_AR).length - 1);
  const father = rng.int(0, FATHER_AR.length - 1);
  const family = rng.int(0, FAMILY_AR.length - 1);
  const firstAr = (female ? FEMALE_AR : MALE_AR)[first];
  const firstEn = (female ? FEMALE_EN : MALE_EN)[first];
  return {
    female,
    full_name_ar: `${firstAr} ${FATHER_AR[father]} ${FAMILY_AR[family]}`,
    full_name_en: `${firstEn} ${FATHER_EN[father]} ${FAMILY_EN[family]}`,
    first_ar: firstAr,
    first_en: firstEn,
  };
}

function nationalId(rng, birthYear, serial) {
  const year = String(birthYear).slice(-2);
  const month = String(rng.int(1, 12)).padStart(2, '0');
  const day = String(rng.int(1, 28)).padStart(2, '0');
  const gov = String(rng.int(1, 35)).padStart(2, '0');
  const seq = String(serial % 1000).padStart(3, '0');
  const body = `3${year}${month}${day}${gov}${seq}`;
  const check = String(body.split('').reduce((sum, digit) => sum + Number(digit), 0) % 10);
  return `${body}${check}`;
}

function phone(rng, serial) {
  const prefix = ['010', '011', '012', '015'][serial % 4];
  const rest = String(10000000 + (rng.int(0, 8999999) + serial * 97) % 90000000).padStart(8, '0');
  return `${prefix}${rest}`;
}

module.exports = { person, nationalId, phone };

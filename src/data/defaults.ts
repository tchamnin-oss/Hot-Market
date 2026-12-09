import type { Category, ColorTone, IngredientItem } from '../types';

export interface ImagePreset {
  label: string;
  url: string;
  tone: ColorTone;
}

export const CATEGORY_IMAGE_PRESETS: ImagePreset[] = [
  {
    label: 'เนื้อสัตว์',
    url: '/src/assets/images/cat_meat_1796758522687.jpg',
    tone: 'rose',
  },
  {
    label: 'Seafood / อาหารทะเล',
    url: '/src/assets/images/cat_seafood_1796760217610.jpg',
    tone: 'sky',
  },
  {
    label: 'ผักสด',
    url: '/src/assets/images/cat_vegetables_1796758525191.jpg',
    tone: 'emerald',
  },
  {
    label: 'Arab / ตะวันออกกลาง',
    url: '/src/assets/images/cat_arub_1796758526918.jpg',
    tone: 'amber',
  },
  {
    label: 'ABF / อาหารเช้า',
    url: '/src/assets/images/cat_abf_1796758527624.jpg',
    tone: 'sky',
  },
  {
    label: 'Dry store / ของแห้ง',
    url: '/src/assets/images/cat_dry_store_1796758528891.jpg',
    tone: 'stone',
  },
  {
    label: 'Dairy Product / นม เนย ชีส',
    url: '/src/assets/images/cat_dairy_product_1796806965400.jpg',
    tone: 'sky',
  },
  {
    label: 'All You Can Eat / บุฟเฟ่ต์',
    url: '/src/assets/images/cat_all_you_can_eat_1796806966630.jpg',
    tone: 'amber',
  },
  {
    label: 'อื่นๆ / อุปกรณ์ครัว',
    url: '/src/assets/images/cat_others_1796758528780.jpg',
    tone: 'slate',
  },
];

export const COLOR_TONE_OPTIONS: { value: ColorTone; label: string; gradient: string }[] = [
  { value: 'emerald', label: 'เขียวใบไม้', gradient: 'from-emerald-900 via-emerald-800 to-teal-900' },
  { value: 'rose', label: 'แดงเนื้อสด', gradient: 'from-rose-950 via-rose-900 to-stone-900' },
  { value: 'amber', label: 'ทองเครื่องเทศ', gradient: 'from-amber-900 via-amber-800 to-stone-900' },
  { value: 'sky', label: 'ฟ้าอาหารเช้า', gradient: 'from-slate-800 via-sky-900 to-slate-900' },
  { value: 'stone', label: 'เทาของแห้ง', gradient: 'from-stone-800 via-stone-700 to-zinc-900' },
  { value: 'slate', label: 'สเตนเลส', gradient: 'from-zinc-800 via-slate-800 to-zinc-900' },
];

export const COMMON_UNITS: string[] = [
  'กก.',
  'กรัม',
  'แพ็ค',
  'ถุง',
  'มัด',
  'ขวด',
  'กระป๋อง',
  'แผง',
  'กล่อง',
  'ม้วน',
  'ชิ้น',
  'ลิตร',
  'ลูก',
  'หัว',
  'แกลลอน',
  'ปี๊ป',
];

export const SEAFOOD_CATEGORY: Category = {
  id: 'cat_seafood',
  name: 'Seafood',
  description: 'กุ้ง ปลา แซลมอน ปลาหมึก หอย และปูสด',
  imageUrl: '/src/assets/images/cat_seafood_1796760217610.jpg',
  colorTone: 'sky',
  sortOrder: 1,
};

export const SEAFOOD_DEFAULT_ITEMS: IngredientItem[] = [
  { id: 'item_sea_1', categoryId: 'cat_seafood', name: 'กุ้งขาวสด', unit: 'กก.', defaultQty: 2, note: 'ไซซ์ 30-40 ตัว/กก.', sortOrder: 0 },
  { id: 'item_sea_2', categoryId: 'cat_seafood', name: 'กุ้งกุลาดำ / กุ้งแม่น้ำ', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 1 },
  { id: 'item_sea_3', categoryId: 'cat_seafood', name: 'แซลมอนฟิลเลต์', unit: 'กก.', defaultQty: 1, note: 'สด แล่ติดหนัง', sortOrder: 2 },
  { id: 'item_sea_4', categoryId: 'cat_seafood', name: 'ปลากะพงขาวฟิลเลต์', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 3 },
  { id: 'item_sea_5', categoryId: 'cat_seafood', name: 'ปลาหมึกกล้วยสด', unit: 'กก.', defaultQty: 1, note: 'ลอกหนังทำความสะอาด', sortOrder: 4 },
  { id: 'item_sea_6', categoryId: 'cat_seafood', name: 'หอยแมลงภู่สด', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_sea_7', categoryId: 'cat_seafood', name: 'หอยเชลล์', unit: 'แพ็ค', defaultQty: 1, note: '', sortOrder: 6 },
  { id: 'item_sea_8', categoryId: 'cat_seafood', name: 'เนื้อปูก้อน', unit: 'แพ็ค', defaultQty: 1, note: '', sortOrder: 7 },
];

export const DAIRY_PRODUCT_CATEGORY: Category = {
  id: 'cat_dairy_product',
  name: 'Dairy Product',
  description: 'นมสด เนย ชีส วิปปิ้งครีม โยเกิร์ต',
  imageUrl: '/src/assets/images/cat_dairy_product_1796806965400.jpg',
  colorTone: 'sky',
  sortOrder: 6,
};

export const DAIRY_PRODUCT_DEFAULT_ITEMS: IngredientItem[] = [
  { id: 'item_dairy_1', categoryId: 'cat_dairy_product', name: 'นมสดจืด (Full Cream)', unit: 'แกลลอน', defaultQty: 2, note: '2 ลิตร/แกลลอน', sortOrder: 0 },
  { id: 'item_dairy_2', categoryId: 'cat_dairy_product', name: 'เนยสดจืด (Unsalted Butter)', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 1 },
  { id: 'item_dairy_3', categoryId: 'cat_dairy_product', name: 'วิปปิ้งครีม (Whipping Cream)', unit: 'กล่อง', defaultQty: 2, note: '1 ลิตร/กล่อง', sortOrder: 2 },
  { id: 'item_dairy_4', categoryId: 'cat_dairy_product', name: 'มอสซาเรลล่าชีสขูด', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 3 },
  { id: 'item_dairy_5', categoryId: 'cat_dairy_product', name: 'เชดดาร์ชีสแผ่น', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 4 },
  { id: 'item_dairy_6', categoryId: 'cat_dairy_product', name: 'พาร์เมซานชีส', unit: 'แพ็ค', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_dairy_7', categoryId: 'cat_dairy_product', name: 'ครีมชีส (Cream Cheese)', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 6 },
  { id: 'item_dairy_8', categoryId: 'cat_dairy_product', name: 'โยเกิร์ตรสธรรมชาติ', unit: 'ถ้วย', defaultQty: 4, note: '', sortOrder: 7 },
];

export const ALL_YOU_CAN_EAT_CATEGORY: Category = {
  id: 'cat_all_you_can_eat',
  name: 'All You Can Eat',
  description: 'วัตถุดิบบุฟเฟ่ต์ ชาบู ปิ้งย่าง เครื่องเคียง น้ำจิ้ม',
  imageUrl: '/src/assets/images/cat_all_you_can_eat_1796806966630.jpg',
  colorTone: 'amber',
  sortOrder: 7,
};

export const ALL_YOU_CAN_EAT_DEFAULT_ITEMS: IngredientItem[] = [
  { id: 'item_ayce_1', categoryId: 'cat_all_you_can_eat', name: 'เนื้อวัวสไลซ์ (ชาบู/ปิ้งย่าง)', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 0 },
  { id: 'item_ayce_2', categoryId: 'cat_all_you_can_eat', name: 'หมูสามชั้นสไลซ์', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 1 },
  { id: 'item_ayce_3', categoryId: 'cat_all_you_can_eat', name: 'สันคอหมูสไลซ์', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 2 },
  { id: 'item_ayce_4', categoryId: 'cat_all_you_can_eat', name: 'ลูกชิ้นรวม / เต้าหู้ปลา', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 3 },
  { id: 'item_ayce_5', categoryId: 'cat_all_you_can_eat', name: 'เห็ดเข็มทอง / เห็ดชิเมจิ', unit: 'แพ็ค', defaultQty: 4, note: '', sortOrder: 4 },
  { id: 'item_ayce_6', categoryId: 'cat_all_you_can_eat', name: 'ผักกาดขาว / กวางตุ้งไต้หวัน', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 5 },
  { id: 'item_ayce_7', categoryId: 'cat_all_you_can_eat', name: 'วุ้นเส้น / เส้นอุด้ง', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 6 },
  { id: 'item_ayce_8', categoryId: 'cat_all_you_can_eat', name: 'น้ำจิ้มสุกี้ / น้ำจิ้มซีฟู้ด', unit: 'แกลลอน', defaultQty: 1, note: '', sortOrder: 7 },
];

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'cat_meat',
    name: 'เนื้อสัตว์',
    description: 'หมู ไก่ เนื้อวัว และเนื้อแกะสด',
    imageUrl: '/src/assets/images/cat_meat_1796758522687.jpg',
    colorTone: 'rose',
    sortOrder: 0,
  },
  SEAFOOD_CATEGORY,
  {
    id: 'cat_vegetables',
    name: 'ผัก',
    description: 'ผักใบ ผักหัว สมุนไพร พริก กระเทียม',
    imageUrl: '/src/assets/images/cat_vegetables_1796758525191.jpg',
    colorTone: 'emerald',
    sortOrder: 2,
  },
  {
    id: 'cat_arub',
    name: 'Arab',
    description: 'แป้งพิต้า ทาฮินี ถั่วลูกไก่ ซูแมค ซาตาร์',
    imageUrl: '/src/assets/images/cat_arub_1796758526918.jpg',
    colorTone: 'amber',
    sortOrder: 3,
  },
  {
    id: 'cat_abf',
    name: 'ABF',
    description: 'ไข่ไก่ เบคอน ไส้กรอก ขนมปัง นม เนย ชีส',
    imageUrl: '/src/assets/images/cat_abf_1796758527624.jpg',
    colorTone: 'sky',
    sortOrder: 4,
  },
  {
    id: 'cat_dry_store',
    name: 'Dry store',
    description: 'ข้าวสาร เส้นพาสต้า แป้ง น้ำมัน ซอส เครื่องปรุง',
    imageUrl: '/src/assets/images/cat_dry_store_1796758528891.jpg',
    colorTone: 'stone',
    sortOrder: 5,
  },
  DAIRY_PRODUCT_CATEGORY,
  ALL_YOU_CAN_EAT_CATEGORY,
  {
    id: 'cat_others',
    name: 'อื่นๆ',
    description: 'ฟอยล์ แรป กระดาษทิชชู่ ถุงมือ กล่องอาหาร',
    imageUrl: '/src/assets/images/cat_others_1796758528780.jpg',
    colorTone: 'slate',
    sortOrder: 8,
  },
];

export const DEFAULT_ITEMS: IngredientItem[] = [
  // เนื้อสัตว์
  { id: 'item_meat_1', categoryId: 'cat_meat', name: 'อกไก่ลอกหนัง', unit: 'กก.', defaultQty: 2, note: 'สดใหม่ ไม่ค้าง', sortOrder: 0 },
  { id: 'item_meat_2', categoryId: 'cat_meat', name: 'สะโพกไก่เลาะกระดูก', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 1 },
  { id: 'item_meat_3', categoryId: 'cat_meat', name: 'สันนอกหมู', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 2 },
  { id: 'item_meat_4', categoryId: 'cat_meat', name: 'หมูบด', unit: 'กก.', defaultQty: 1, note: 'ติดมันน้อย', sortOrder: 3 },
  { id: 'item_meat_5', categoryId: 'cat_meat', name: 'เนื้อวัวริบอาย', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 4 },
  { id: 'item_meat_6', categoryId: 'cat_meat', name: 'เนื้อแกะหั่นเต๋า (Halal)', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 5 },

  // Seafood
  ...SEAFOOD_DEFAULT_ITEMS,

  // Dairy Product
  ...DAIRY_PRODUCT_DEFAULT_ITEMS,

  // All You Can Eat
  ...ALL_YOU_CAN_EAT_DEFAULT_ITEMS,

  // ผัก
  { id: 'item_veg_1', categoryId: 'cat_vegetables', name: 'ผักกวางตุ้งฮ่องเต้', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 0 },
  { id: 'item_veg_2', categoryId: 'cat_vegetables', name: 'มะเขือเทศราชินี', unit: 'แพ็ค', defaultQty: 2, note: 'ลูกแน่นไม่ช้ำ', sortOrder: 1 },
  { id: 'item_veg_3', categoryId: 'cat_vegetables', name: 'แครอท', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 2 },
  { id: 'item_veg_4', categoryId: 'cat_vegetables', name: 'บรอกโคลี', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 3 },
  { id: 'item_veg_5', categoryId: 'cat_vegetables', name: 'หอมหัวใหญ่', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 4 },
  { id: 'item_veg_6', categoryId: 'cat_vegetables', name: 'กระเทียมจีน', unit: 'กก.', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_veg_7', categoryId: 'cat_vegetables', name: 'ต้นหอม / ผักชี', unit: 'มัด', defaultQty: 3, note: '', sortOrder: 6 },
  { id: 'item_veg_8', categoryId: 'cat_vegetables', name: 'พริกจินดาแดง', unit: 'กก.', defaultQty: 0.5, note: '', sortOrder: 7 },
  { id: 'item_veg_9', categoryId: 'cat_vegetables', name: 'มะนาวแป้น', unit: 'กก.', defaultQty: 1, note: 'ลูกน้ำเยอะ', sortOrder: 8 },
  { id: 'item_veg_10', categoryId: 'cat_vegetables', name: 'ใบกะเพรา', unit: 'มัด', defaultQty: 2, note: '', sortOrder: 9 },

  // Arub
  { id: 'item_arub_1', categoryId: 'cat_arub', name: 'แป้งพิต้า (Pita Bread)', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 0 },
  { id: 'item_arub_2', categoryId: 'cat_arub', name: 'ซอสงาทาฮินี (Tahini)', unit: 'ขวด', defaultQty: 1, note: '', sortOrder: 1 },
  { id: 'item_arub_3', categoryId: 'cat_arub', name: 'ถั่วลูกไก่กระป๋อง (Chickpeas)', unit: 'กระป๋อง', defaultQty: 4, note: '', sortOrder: 2 },
  { id: 'item_arub_4', categoryId: 'cat_arub', name: 'ผงซูแมค (Sumac)', unit: 'ถุง', defaultQty: 1, note: '', sortOrder: 3 },
  { id: 'item_arub_5', categoryId: 'cat_arub', name: 'เครื่องเทศซาตาร์ (Zaatar)', unit: 'ถุง', defaultQty: 1, note: '', sortOrder: 4 },
  { id: 'item_arub_6', categoryId: 'cat_arub', name: 'น้ำมันมะกอก Extra Virgin', unit: 'ขวด', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_arub_7', categoryId: 'cat_arub', name: 'พาร์สลีย์ใบแบน / สะระแหน่', unit: 'มัด', defaultQty: 2, note: '', sortOrder: 6 },
  { id: 'item_arub_8', categoryId: 'cat_arub', name: 'ข้าวบาสมาติ (Basmati Rice)', unit: 'ถุง', defaultQty: 1, note: 'ถุง 5 กก.', sortOrder: 7 },

  // ABF
  { id: 'item_abf_1', categoryId: 'cat_abf', name: 'ไข่ไก่สด เบอร์ 2', unit: 'แผง', defaultQty: 3, note: '30 ฟอง/แผง', sortOrder: 0 },
  { id: 'item_abf_2', categoryId: 'cat_abf', name: 'เบคอนรมควันสไลซ์', unit: 'แพ็ค', defaultQty: 2, note: 'แพ็ค 1 กก.', sortOrder: 1 },
  { id: 'item_abf_3', categoryId: 'cat_abf', name: 'ไส้กรอกไก่/หมู อาหารเช้า', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 2 },
  { id: 'item_abf_4', categoryId: 'cat_abf', name: 'แฮมแผ่นสไลซ์', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 3 },
  { id: 'item_abf_5', categoryId: 'cat_abf', name: 'ขนมปังแผ่นขาว / โฮลวีต', unit: 'แพ็ค', defaultQty: 3, note: '', sortOrder: 4 },
  { id: 'item_abf_6', categoryId: 'cat_abf', name: 'ครัวซองต์เนยสด', unit: 'กล่อง', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_abf_7', categoryId: 'cat_abf', name: 'นมสดจืด', unit: 'แกลลอน', defaultQty: 2, note: '2 ลิตร/แกลลอน', sortOrder: 6 },
  { id: 'item_abf_8', categoryId: 'cat_abf', name: 'เนยจืด / เชดดาร์ชีสแผ่น', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 7 },

  // Dry store
  { id: 'item_dry_1', categoryId: 'cat_dry_store', name: 'ข้าวหอมมะลิ', unit: 'ถุง', defaultQty: 2, note: 'ถุง 5 กก.', sortOrder: 0 },
  { id: 'item_dry_2', categoryId: 'cat_dry_store', name: 'น้ำมันพืชปาล์ม / ถั่วเหลือง', unit: 'แกลลอน', defaultQty: 1, note: '5 ลิตร', sortOrder: 1 },
  { id: 'item_dry_3', categoryId: 'cat_dry_store', name: 'ซอสหอยนางรม', unit: 'แกลลอน', defaultQty: 1, note: '', sortOrder: 2 },
  { id: 'item_dry_4', categoryId: 'cat_dry_store', name: 'ซีอิ๊วขาว / น้ำปลา', unit: 'ขวด', defaultQty: 2, note: '', sortOrder: 3 },
  { id: 'item_dry_5', categoryId: 'cat_dry_store', name: 'น้ำตาลทรายขาว', unit: 'กก.', defaultQty: 2, note: '', sortOrder: 4 },
  { id: 'item_dry_6', categoryId: 'cat_dry_store', name: 'เกลือป่น / พริกไทยดำเม็ด', unit: 'ถุง', defaultQty: 1, note: '', sortOrder: 5 },
  { id: 'item_dry_7', categoryId: 'cat_dry_store', name: 'เส้นสปาเก็ตตี้ No.2', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 6 },
  { id: 'item_dry_8', categoryId: 'cat_dry_store', name: 'แป้งอเนกประสงค์ / แป้งทอดกรอบ', unit: 'ถุง', defaultQty: 2, note: '', sortOrder: 7 },

  // อื่นๆ
  { id: 'item_oth_1', categoryId: 'cat_others', name: 'แรปห่ออาหาร (Cling Wrap)', unit: 'ม้วน', defaultQty: 1, note: 'หน้ากว้าง 30 ซม.', sortOrder: 0 },
  { id: 'item_oth_2', categoryId: 'cat_others', name: 'ฟอยล์อะลูมิเนียม', unit: 'ม้วน', defaultQty: 1, note: '', sortOrder: 1 },
  { id: 'item_oth_3', categoryId: 'cat_others', name: 'กระดาษทิชชู่ซับมันในครัว', unit: 'แพ็ค', defaultQty: 2, note: '', sortOrder: 2 },
  { id: 'item_oth_4', categoryId: 'cat_others', name: 'ถุงมือยางทำอาหาร (Food Grade)', unit: 'กล่อง', defaultQty: 1, note: 'ไซซ์ M/L', sortOrder: 3 },
  { id: 'item_oth_5', categoryId: 'cat_others', name: 'ถุงขยะดำ', unit: 'แพ็ค', defaultQty: 2, note: '30x40 นิ้ว', sortOrder: 4 },
  { id: 'item_oth_6', categoryId: 'cat_others', name: 'น้ำยาล้างจาน', unit: 'แกลลอน', defaultQty: 1, note: '', sortOrder: 5 },
];

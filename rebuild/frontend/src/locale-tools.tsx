import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./locale-tools.css";
export type Locale = "en" | "hi" | "mr";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Account = { id: string | number; isDemo: boolean } | null;
const storageKey = "medisync-public-language";
const valid = (value: unknown): value is Locale =>
  value === "en" || value === "hi" || value === "mr";
const getPublic = (): Locale => {
  try {
    const v = localStorage.getItem(storageKey);
    return valid(v) ? v : "en";
  } catch {
    return "en";
  }
};
const dictionary: Record<string, [string, string]> = {
  "Account and privacy": ["खाता और गोपनीयता", "खाते आणि गोपनीयता"],
  "Your data and account.": ["आपका डेटा और खाता।", "तुमचा डेटा आणि खाते."],
  "Manage your own data export and account status.": [
    "अपने डेटा निर्यात और खाते की स्थिति प्रबंधित करें।",
    "तुमच्या डेटा निर्यातीचे आणि खाते स्थितीचे व्यवस्थापन करा.",
  ],
  "Download account information": [
    "खाते की जानकारी डाउनलोड करें",
    "खात्याची माहिती डाउनलोड करा",
  ],
  "Download my data": ["मेरा डेटा डाउनलोड करें", "माझा डेटा डाउनलोड करा"],
  "Download a local JSON export of records scoped to your account. The export may contain private information; store it securely and do not share it publicly.":
    [
      "अपने खाते तक सीमित रिकॉर्ड का स्थानीय JSON निर्यात डाउनलोड करें। इसमें निजी जानकारी हो सकती है; सुरक्षित रखें और सार्वजनिक रूप से साझा न करें।",
      "तुमच्या खात्यापुरत्या नोंदींचा स्थानिक JSON निर्यात डाउनलोड करा. यात खाजगी माहिती असू शकते; ती सुरक्षित ठेवा आणि सार्वजनिकपणे शेअर करू नका.",
    ],
  "Account support": ["खाता सहायता", "खाते सहाय्य"],
  "How can we help?": ["हम आपकी कैसे मदद करें?", "आम्ही तुमची कशी मदत करू शकतो?"],
  "Create support request": ["सहायता अनुरोध बनाएँ", "सहाय्य विनंती तयार करा"],
  Subject: ["विषय", "विषय"],
  Message: ["संदेश", "संदेश"],
  "Your inquiries": ["आपके अनुरोध", "तुमच्या विनंत्या"],
  "Record a support inquiry. Do not enter medical information, credentials, or emergency requests.":
    [
      "सहायता अनुरोध दर्ज करें। चिकित्सा जानकारी, लॉगिन विवरण या आपातकालीन अनुरोध दर्ज न करें।",
      "सहाय्य विनंती नोंदवा. वैद्यकीय माहिती, लॉगिन तपशील किंवा आपत्कालीन विनंत्या प्रविष्ट करू नका.",
    ],
  "Support request saved.": ["सहायता अनुरोध सहेजा गया।", "सहाय्य विनंती जतन झाली."],
  "MediSync platform resources": [
    "MediSync प्लेटफ़ॉर्म संसाधन",
    "MediSync प्लॅटफॉर्म संसाधने",
  ],
  "Help center.": ["सहायता केंद्र।", "मदत केंद्र."],
  "Published platform guidance, privacy and account instructions. Demonstration content only, not medical advice.":
    [
      "प्रकाशित प्लेटफ़ॉर्म मार्गदर्शन, गोपनीयता और खाता निर्देश। केवल डेमो सामग्री, चिकित्सा सलाह नहीं।",
      "प्रकाशित प्लॅटफॉर्म मार्गदर्शन, गोपनीयता आणि खाते सूचना. केवळ डेमो मजकूर, वैद्यकीय सल्ला नाही.",
    ],
  "Published help articles": ["प्रकाशित सहायता लेख", "प्रकाशित मदत लेख"],
  Category: ["श्रेणी", "श्रेणी"],
  "Article category": ["लेख की श्रेणी", "लेखाची श्रेणी"],
  "All categories": ["सभी श्रेणियाँ", "सर्व श्रेण्या"],
  "Read article": ["लेख पढ़ें", "लेख वाचा"],
  Published: ["प्रकाशित", "प्रकाशित"],
  "No help articles published yet": [
    "अभी कोई सहायता लेख प्रकाशित नहीं हुआ है",
    "अद्याप मदत लेख प्रकाशित झालेले नाहीत",
  ],
  "Published platform guides will appear here. We do not invent medical articles.":
    [
      "प्रकाशित प्लेटफ़ॉर्म मार्गदर्शिकाएँ यहाँ दिखेंगी। हम काल्पनिक चिकित्सा लेख नहीं बनाते।",
      "प्रकाशित प्लॅटफॉर्म मार्गदर्शिका येथे दिसतील. आम्ही काल्पनिक वैद्यकीय लेख तयार करत नाही.",
    ],
  "Open support": ["सहायता खोलें", "सहाय्य उघडा"],
  "Switch to light theme": ["हल्की थीम पर जाएँ", "फिकट थीमवर जा"],
  "Switch to dark theme": ["गहरी थीम पर जाएँ", "गडद थीमवर जा"],
  "Authentication required": ["प्रमाणीकरण आवश्यक है", "प्रमाणीकरण आवश्यक आहे"],
  "Password verification failed": [
    "पासवर्ड सत्यापन विफल हुआ",
    "पासवर्ड पडताळणी अयशस्वी झाली",
  ],
  "Healthcare, connected.": ["स्वास्थ्य सेवाएँ, एक साथ।", "आरोग्य सेवा, एकत्र."],
  Home: ["होम", "मुख्यपृष्ठ"],
  "Find doctors": ["डॉक्टर खोजें", "डॉक्टर शोधा"],
  Hospitals: ["अस्पताल", "रुग्णालये"],
  Pharmacy: ["दवा केंद्र", "औषध केंद्र"],
  Laboratories: ["प्रयोगशालाएँ", "प्रयोगशाळा"],
  "Care services": ["देखभाल सेवाएँ", "आरोग्य सेवा"],
  Help: ["सहायता", "मदत"],
  "Emergency info": ["आपातकालीन जानकारी", "आपत्कालीन माहिती"],
  "Sign in": ["साइन इन करें", "साइन इन करा"],
  "Get started": ["शुरू करें", "सुरू करा"],
  "My dashboard": ["मेरा डैशबोर्ड", "माझा डॅशबोर्ड"],
  "Main navigation": ["मुख्य नेविगेशन", "मुख्य नेव्हिगेशन"],
  "Toggle navigation": ["नेविगेशन खोलें या बंद करें", "नेव्हिगेशन उघडा किंवा बंद करा"],
  "Skip to content": ["मुख्य सामग्री पर जाएँ", "मुख्य मजकुराकडे जा"],
  "Better-organized healthcare, one step at a time.": [
    "स्वास्थ्य संबंधी जानकारी को व्यवस्थित रखें, एक कदम हर बार।",
    "आरोग्यविषयक माहिती अधिक सुव्यवस्थित करा, एका वेळी एक पाऊल.",
  ],
  Explore: ["देखें", "पाहा"],
  "Create an account": ["खाता बनाएँ", "खाते तयार करा"],
  "Platform help": ["प्लेटफ़ॉर्म सहायता", "प्लॅटफॉर्म मदत"],
  "Demo reviews": ["डेमो समीक्षाएँ", "डेमो अभिप्राय"],
  "Emergency information": ["आपातकालीन जानकारी", "आपत्कालीन माहिती"],
  Important: ["महत्वपूर्ण", "महत्त्वाचे"],
  "Not an emergency or diagnostic service.": [
    "यह आपातकालीन या निदान सेवा नहीं है।",
    "ही आपत्कालीन किंवा निदान सेवा नाही.",
  ],
  "Use only supported, verified care services.": [
    "केवल समर्थित और सत्यापित देखभाल सेवाओं का उपयोग करें।",
    "फक्त समर्थित, सत्यापित आरोग्य सेवा वापरा.",
  ],
  "Never enter another person's private data.": [
    "किसी अन्य व्यक्ति की निजी जानकारी दर्ज न करें।",
    "इतर कोणाचीही खाजगी माहिती प्रविष्ट करू नका.",
  ],
  "Your personal healthcare workspace": [
    "आपका निजी स्वास्थ्य कार्यक्षेत्र",
    "तुमचे वैयक्तिक आरोग्य कार्यक्षेत्र",
  ],
  "Your health.": ["आपका स्वास्थ्य।", "तुमचे आरोग्य."],
  "Connected.": ["एक साथ।", "एकत्र."],
  "Simplified.": ["सरल।", "सोपे."],
  "Manage appointments, personal health notes and everyday wellbeing in one intelligent, organized platform.":
    [
      "अपॉइंटमेंट, निजी स्वास्थ्य नोट्स और दैनिक स्वास्थ्य से जुड़ी जानकारी एक व्यवस्थित प्लेटफ़ॉर्म पर रखें।",
      "अपॉइंटमेंट, वैयक्तिक आरोग्य नोंदी आणि दैनंदिन आरोग्यविषयक माहिती एका सुव्यवस्थित प्लॅटफॉर्मवर ठेवा.",
    ],
  "Search doctors and specialties": [
    "डॉक्टर और विशेषज्ञताएँ खोजें",
    "डॉक्टर आणि विशेषता शोधा",
  ],
  "Search doctors, specialties or cities": [
    "डॉक्टर, विशेषज्ञता या शहर खोजें",
    "डॉक्टर, विशेषता किंवा शहर शोधा",
  ],
  Search: ["खोजें", "शोधा"],
  "Explore MediSync": ["MediSync देखें", "MediSync पाहा"],
  "Your information stays within authorized account workflows.": [
    "आपकी जानकारी अधिकृत खाता प्रक्रियाओं तक सीमित है।",
    "तुमची माहिती अधिकृत खाते प्रक्रियांपुरती मर्यादित आहे.",
  ],
  "In one place": ["एक ही जगह", "एकाच ठिकाणी"],
  "Make your healthcare simpler.": [
    "स्वास्थ्य संबंधी काम आसान बनाएँ।",
    "आरोग्यविषयक कामे सोपी करा.",
  ],
  "Practical tools for the moments that matter.": [
    "ज़रूरी समय के लिए उपयोगी साधन।",
    "महत्त्वाच्या क्षणांसाठी उपयुक्त साधने.",
  ],
  "Your workspace": ["आपका कार्यक्षेत्र", "तुमचे कार्यक्षेत्र"],
  "Find a doctor": ["डॉक्टर खोजें", "डॉक्टर शोधा"],
  "Explore the available directory and appointment slots.": [
    "उपलब्ध निर्देशिका और अपॉइंटमेंट समय देखें।",
    "उपलब्ध निर्देशिका आणि अपॉइंटमेंट वेळा पाहा.",
  ],
  "Explore doctors": ["डॉक्टर देखें", "डॉक्टर पाहा"],
  "Manage appointments": ["अपॉइंटमेंट प्रबंधित करें", "अपॉइंटमेंट व्यवस्थापित करा"],
  "Book, review and cancel your consultations in one place.": [
    "अपने अपॉइंटमेंट एक ही जगह अनुरोध करें, देखें और रद्द करें।",
    "तुमच्या अपॉइंटमेंटची विनंती, पाहणी आणि रद्द करणे एकाच ठिकाणी करा.",
  ],
  "View appointments": ["अपॉइंटमेंट देखें", "अपॉइंटमेंट पाहा"],
  "Your health record": ["आपका स्वास्थ्य रिकॉर्ड", "तुमची आरोग्य नोंद"],
  "Organize your personal notes and manage your information.": [
    "अपने निजी नोट्स और जानकारी व्यवस्थित रखें।",
    "वैयक्तिक नोंदी आणि माहिती व्यवस्थित ठेवा.",
  ],
  "Open records": ["रिकॉर्ड खोलें", "नोंदी उघडा"],
  "Everyday wellbeing": ["दैनिक स्वास्थ्य", "दैनंदिन आरोग्य"],
  "Keep your own measurements and medicine reminders together.": [
    "अपने माप और दवा अनुस्मारक साथ रखें।",
    "स्वतःची मोजमापे आणि औषध स्मरणपत्रे एकत्र ठेवा.",
  ],
  "Track wellbeing": ["स्वास्थ्य जानकारी दर्ज करें", "आरोग्यविषयक माहिती नोंदवा"],
  "Pharmacy requests": ["दवा केंद्र अनुरोध", "औषध केंद्र विनंत्या"],
  "Review the catalog and request nonprescription items. No checkout or delivery.":
    [
      "सूची देखें और गैर-पर्ची वाले डेमो उत्पादों का अनुरोध करें। खरीद या डिलीवरी नहीं।",
      "सूची पाहा आणि प्रिस्क्रिप्शन नसलेल्या डेमो वस्तूंची विनंती करा. खरेदी किंवा वितरण नाही.",
    ],
  "Browse pharmacy catalog": ["दवा सूची देखें", "औषध सूची पाहा"],
  "Laboratory requests": ["प्रयोगशाला अनुरोध", "प्रयोगशाळा विनंत्या"],
  "Explore available administrative test requests; clinical interpretation is unavailable.":
    [
      "प्रशासनिक जाँच अनुरोध देखें; चिकित्सीय व्याख्या उपलब्ध नहीं है।",
      "प्रशासकीय तपासणी विनंत्या पाहा; वैद्यकीय अर्थ लावण्याची सेवा उपलब्ध नाही.",
    ],
  "Browse laboratory catalog": ["प्रयोगशाला सूची देखें", "प्रयोगशाळा सूची पाहा"],
  "Designed around your privacy": [
    "आपकी गोपनीयता को ध्यान में रखकर",
    "तुमची गोपनीयता लक्षात घेऊन",
  ],
  "Care belongs in your hands.": [
    "अपनी जानकारी अपने नियंत्रण में रखें।",
    "स्वतःची माहिती स्वतःच्या नियंत्रणात ठेवा.",
  ],
  "Start with your account, explore your care options and keep your health information organized. Clinical and external services are enabled only where verified.":
    [
      "अपने खाते से शुरू करें, उपलब्ध विकल्प देखें और जानकारी व्यवस्थित रखें। चिकित्सीय और बाहरी सेवाएँ केवल सत्यापन के बाद उपलब्ध होती हैं।",
      "तुमच्या खात्यापासून सुरुवात करा, उपलब्ध पर्याय पाहा आणि माहिती सुव्यवस्थित ठेवा. वैद्यकीय आणि बाह्य सेवा सत्यापनानंतरच उपलब्ध होतात.",
    ],
  "Loading your information…": [
    "आपकी जानकारी लोड हो रही है…",
    "तुमची माहिती लोड होत आहे…",
  ],
  "Welcome to MediSync": [
    "MediSync में आपका स्वागत है",
    "MediSync मध्ये तुमचे स्वागत आहे",
  ],
  "All your health,": ["आपकी स्वास्थ्य जानकारी,", "तुमची आरोग्य माहिती,"],
  "one place.": ["एक ही जगह।", "एकाच ठिकाणी."],
  "Find care, organize information and keep track of your everyday wellbeing.":
    [
      "देखभाल के विकल्प देखें, जानकारी व्यवस्थित करें और दैनिक स्वास्थ्य का रिकॉर्ड रखें।",
      "आरोग्य सेवेचे पर्याय पाहा, माहिती सुव्यवस्थित करा आणि दैनंदिन आरोग्य नोंद ठेवा.",
    ],
  "Your account starts here": ["अपना खाता यहाँ से शुरू करें", "तुमचे खाते येथून सुरू करा"],
  "Good to see you": ["आपसे मिलकर खुशी हुई", "तुमचे स्वागत आहे"],
  "Create your account": ["अपना खाता बनाएँ", "तुमचे खाते तयार करा"],
  "Welcome back": ["फिर से स्वागत है", "पुन्हा स्वागत आहे"],
  "Register a patient account to get started.": [
    "शुरू करने के लिए मरीज का खाता बनाएँ।",
    "सुरुवात करण्यासाठी रुग्ण खाते तयार करा.",
  ],
  "Sign in to your MediSync workspace.": [
    "अपने MediSync कार्यक्षेत्र में साइन इन करें।",
    "तुमच्या MediSync कार्यक्षेत्रात साइन इन करा.",
  ],
  "Full name": ["पूरा नाम", "पूर्ण नाव"],
  "Email address": ["ईमेल पता", "ईमेल पत्ता"],
  Password: ["पासवर्ड", "पासवर्ड"],
  "Use a strong, unique password of at least 12 characters.": [
    "कम से कम 12 अक्षरों का मज़बूत, अलग पासवर्ड इस्तेमाल करें।",
    "किमान 12 वर्णांचा मजबूत व वेगळा पासवर्ड वापरा.",
  ],
  "Two-factor code": ["दो-चरण सत्यापन कोड", "द्वि-घटक प्रमाणीकरण कोड"],
  "Please wait…": ["कृपया प्रतीक्षा करें…", "कृपया प्रतीक्षा करा…"],
  "Create patient account": ["मरीज का खाता बनाएँ", "रुग्ण खाते तयार करा"],
  "Recover demo account password": [
    "डेमो खाते का पासवर्ड पुनर्प्राप्त करें",
    "डेमो खात्याचा पासवर्ड पुनर्प्राप्त करा",
  ],
  "Already have an account?": ["पहले से खाता है?", "आधीच खाते आहे?"],
  "New to MediSync?": ["MediSync पर नए हैं?", "MediSync वर नवीन आहात?"],
  "Do not use real sensitive medical information in a demo environment.": [
    "डेमो में वास्तविक संवेदनशील चिकित्सा जानकारी दर्ज न करें।",
    "डेमोमध्ये खरी संवेदनशील वैद्यकीय माहिती प्रविष्ट करू नका.",
  ],
  "Two-factor authentication is required. Enter a current authenticator code or an unused backup code. No session has been created yet.":
    [
      "दो-चरण सत्यापन आवश्यक है। मौजूदा प्रमाणीकरण कोड या अप्रयुक्त बैकअप कोड दर्ज करें। अभी सत्र नहीं बनाया गया है।",
      "द्वि-घटक प्रमाणीकरण आवश्यक आहे. सध्याचा प्रमाणीकरण कोड किंवा न वापरलेला बॅकअप कोड प्रविष्ट करा. अद्याप सत्र तयार झालेले नाही.",
    ],
  Overview: ["अवलोकन", "आढावा"],
  Appointments: ["अपॉइंटमेंट", "अपॉइंटमेंट"],
  "Appointment waitlist": ["अपॉइंटमेंट प्रतीक्षा सूची", "अपॉइंटमेंट प्रतीक्षा यादी"],
  "Appointment queue": ["अपॉइंटमेंट कतार", "अपॉइंटमेंट रांग"],
  "Audit summary": ["ऑडिट सारांश", "लेखापरीक्षण सारांश"],
  "Integration status": ["एकीकरण स्थिति", "एकत्रीकरण स्थिती"],
  "Saved providers": ["सहेजे गए सेवा प्रदाता", "जतन केलेले सेवा प्रदाते"],
  "Health tracking": ["स्वास्थ्य रिकॉर्डिंग", "आरोग्य नोंद"],
  "Health trends": ["स्वास्थ्य रुझान", "आरोग्य कल"],
  "Medicine reminders": ["दवा अनुस्मारक", "औषध स्मरणपत्रे"],
  "Health notes": ["स्वास्थ्य नोट्स", "आरोग्य नोंदी"],
  "Sharing permissions": ["साझा करने की अनुमतियाँ", "सामायिकरण परवानग्या"],
  "Lab requests": ["प्रयोगशाला अनुरोध", "प्रयोगशाळा विनंत्या"],
  "Insurance requests": ["बीमा अनुरोध", "विमा विनंत्या"],
  "Organization application": ["संस्था का आवेदन", "संस्था अर्ज"],
  "Family profiles": ["परिवार प्रोफ़ाइल", "कुटुंब प्रोफाइल"],
  "Health passport": ["स्वास्थ्य पासपोर्ट", "आरोग्य पासपोर्ट"],
  "Hospital intake": ["अस्पताल प्रवेश अनुरोध", "रुग्णालय प्रवेश विनंत्या"],
  "My demo reviews": ["मेरी डेमो समीक्षाएँ", "माझे डेमो अभिप्राय"],
  "Emergency training": ["आपातकालीन प्रशिक्षण", "आपत्कालीन प्रशिक्षण"],
  "Help article editor": ["सहायता लेख संपादक", "मदत लेख संपादक"],
  "Review moderation": ["समीक्षा मॉडरेशन", "अभिप्राय परीक्षण"],
  "Account and data": ["खाता और डेटा", "खाते आणि डेटा"],
  "Security and sessions": ["सुरक्षा और सत्र", "सुरक्षा आणि सत्रे"],
  Notifications: ["सूचनाएँ", "सूचना"],
  Profile: ["प्रोफ़ाइल", "प्रोफाइल"],
  Support: ["सहायता", "सहाय्य"],
  "Support demo queue": ["सहायता डेमो कतार", "सहाय्य डेमो रांग"],
  Availability: ["उपलब्धता", "उपलब्धता"],
  "Provider feedback responses": [
    "सेवा प्रदाता की प्रतिक्रियाएँ",
    "सेवा प्रदात्यांचे प्रतिसाद",
  ],
  "Provider leave": ["सेवा प्रदाता की छुट्टी", "सेवा प्रदात्याची रजा"],
  "Consented health notes": ["सहमति वाले स्वास्थ्य नोट्स", "संमती असलेल्या आरोग्य नोंदी"],
  "Care workspace": ["देखभाल कार्यक्षेत्र", "आरोग्य सेवा कार्यक्षेत्र"],
  "Health information": ["स्वास्थ्य जानकारी", "आरोग्य माहिती"],
  Account: ["खाता", "खाते"],
  Operations: ["संचालन", "कार्यसंचालन"],
  "Workspace navigation": ["कार्यक्षेत्र नेविगेशन", "कार्यक्षेत्र नेव्हिगेशन"],
  "Close menu": ["मेनू बंद करें", "मेनू बंद करा"],
  "Open menu": ["मेनू खोलें", "मेनू उघडा"],
  Workspace: ["कार्यक्षेत्र", "कार्यक्षेत्र"],
  "Your health information should remain private.": [
    "आपकी स्वास्थ्य जानकारी निजी रहनी चाहिए।",
    "तुमची आरोग्य माहिती खाजगी राहिली पाहिजे.",
  ],
  "Use only authorized account access.": [
    "केवल अधिकृत खाता पहुँच का उपयोग करें।",
    "फक्त अधिकृत खाते प्रवेश वापरा.",
  ],
  "Sign out": ["साइन आउट करें", "साइन आउट करा"],
  "Demo workspace. Do not enter real patient information.": [
    "डेमो कार्यक्षेत्र। वास्तविक मरीज की जानकारी दर्ज न करें।",
    "डेमो कार्यक्षेत्र. खरी रुग्ण माहिती प्रविष्ट करू नका.",
  ],
  "This service is unavailable for your account": [
    "यह सेवा आपके खाते के लिए उपलब्ध नहीं है",
    "ही सेवा तुमच्या खात्यासाठी उपलब्ध नाही",
  ],
  "Use the services listed in your workspace. Verified professional access is required for clinical services.":
    [
      "अपने कार्यक्षेत्र की सूचीबद्ध सेवाएँ उपयोग करें। चिकित्सीय सेवाओं के लिए सत्यापित पेशेवर पहुँच आवश्यक है।",
      "तुमच्या कार्यक्षेत्रातील सूचीबद्ध सेवा वापरा. वैद्यकीय सेवांसाठी सत्यापित व्यावसायिक प्रवेश आवश्यक आहे.",
    ],
  "Back to overview": ["अवलोकन पर वापस जाएँ", "आढाव्याकडे परत जा"],
  "Your health at a glance": [
    "आपका स्वास्थ्य एक नज़र में",
    "तुमचे आरोग्य एका दृष्टिक्षेपात",
  ],
  Hello: ["नमस्ते", "नमस्कार"],
  there: ["दोस्त", "मित्र"],
  "Here’s your personal healthcare workspace.": [
    "यह आपका निजी स्वास्थ्य कार्यक्षेत्र है।",
    "हे तुमचे वैयक्तिक आरोग्य कार्यक्षेत्र आहे.",
  ],
  "Review the workflows available to your account.": [
    "आपके खाते के लिए उपलब्ध प्रक्रियाएँ देखें।",
    "तुमच्या खात्यासाठी उपलब्ध प्रक्रिया पाहा.",
  ],
  "Book appointment": ["अपॉइंटमेंट का अनुरोध करें", "अपॉइंटमेंटची विनंती करा"],
  "Health workspace": ["स्वास्थ्य कार्यक्षेत्र", "आरोग्य कार्यक्षेत्र"],
  "Small steps toward better organization.": [
    "बेहतर व्यवस्था की ओर छोटे कदम।",
    "चांगल्या व्यवस्थेकडे छोटी पावले.",
  ],
  "Manage appointments and personal health details in one place.": [
    "अपॉइंटमेंट और निजी स्वास्थ्य जानकारी एक ही जगह रखें।",
    "अपॉइंटमेंट आणि वैयक्तिक आरोग्य माहिती एकाच ठिकाणी ठेवा.",
  ],
  "Contact support": ["सहायता से संपर्क करें", "सहाय्याशी संपर्क साधा"],
  "Quick actions": ["त्वरित कार्य", "त्वरित कृती"],
  "Active appointments": ["सक्रिय अपॉइंटमेंट", "सक्रिय अपॉइंटमेंट"],
  "Manage reminders": ["अनुस्मारक प्रबंधित करें", "स्मरणपत्रे व्यवस्थापित करा"],
  "Health readings": ["स्वास्थ्य माप", "आरोग्य मोजमापे"],
  "View readings": ["माप देखें", "मोजमापे पाहा"],
  "Upcoming appointments": ["आगामी अपॉइंटमेंट", "आगामी अपॉइंटमेंट"],
  "Your current appointment requests and bookings.": [
    "आपके मौजूदा अपॉइंटमेंट अनुरोध और बुकिंग।",
    "तुमच्या सध्याच्या अपॉइंटमेंट विनंत्या आणि बुकिंग.",
  ],
  "View all": ["सभी देखें", "सर्व पाहा"],
  "Nothing scheduled yet": [
    "अभी कोई समय निर्धारित नहीं है",
    "अद्याप काहीही नियोजित नाही",
  ],
  "When you request an appointment, it will appear here.": [
    "अपॉइंटमेंट अनुरोध करने पर वह यहाँ दिखेगा।",
    "अपॉइंटमेंटची विनंती केल्यावर ती येथे दिसेल.",
  ],
  "New appointment requests will appear here.": [
    "नए अपॉइंटमेंट अनुरोध यहाँ दिखेंगे।",
    "नवीन अपॉइंटमेंट विनंत्या येथे दिसतील.",
  ],
  "Service availability": ["सेवा उपलब्धता", "सेवा उपलब्धता"],
  "View integration status": ["एकीकरण स्थिति देखें", "एकत्रीकरण स्थिती पाहा"],
  "Page not found": ["पृष्ठ नहीं मिला", "पृष्ठ सापडले नाही"],
  "This page is not available.": ["यह पृष्ठ उपलब्ध नहीं है।", "हे पृष्ठ उपलब्ध नाही."],
  "Return home": ["मुख्य पृष्ठ पर लौटें", "मुख्यपृष्ठावर परत जा"],
  "Could not connect to MediSync. Check your connection and try again.": [
    "MediSync से कनेक्ट नहीं हो सका। कनेक्शन जाँचें और फिर कोशिश करें।",
    "MediSync शी संपर्क झाला नाही. कनेक्शन तपासा आणि पुन्हा प्रयत्न करा.",
  ],
  "MediSync is temporarily unavailable. Please try again.": [
    "MediSync अभी उपलब्ध नहीं है। फिर कोशिश करें।",
    "MediSync तात्पुरते उपलब्ध नाही. पुन्हा प्रयत्न करा.",
  ],
  "The request could not be completed.": [
    "अनुरोध पूरा नहीं हो सका।",
    "विनंती पूर्ण झाली नाही.",
  ],
  "Something went wrong. Please try again.": [
    "कुछ गलत हुआ। फिर कोशिश करें।",
    "काहीतरी चुकले. पुन्हा प्रयत्न करा.",
  ],
  "Invalid email or password": [
    "ईमेल या पासवर्ड गलत है",
    "ईमेल किंवा पासवर्ड चुकीचा आहे",
  ],
  "Invalid two-factor code": [
    "दो-चरण सत्यापन कोड गलत है",
    "द्वि-घटक प्रमाणीकरण कोड चुकीचा आहे",
  ],
  Language: ["भाषा", "भाषा"],
  "Could not save language. Please try again.": [
    "भाषा सहेजी नहीं जा सकी। फिर कोशिश करें।",
    "भाषा जतन झाली नाही. पुन्हा प्रयत्न करा.",
  ],
  "Saving language…": ["भाषा सहेज रहे हैं…", "भाषा जतन होत आहे…"],
  "Language preference unavailable. Try again.": [
    "भाषा प्राथमिकता उपलब्ध नहीं है। फिर कोशिश करें।",
    "भाषा प्राधान्य उपलब्ध नाही. पुन्हा प्रयत्न करा.",
  ],
  "Only selected interface labels are translated. User content and clinical text remain unchanged.":
    [
      "केवल चुने गए इंटरफ़ेस लेबल अनूदित हैं। उपयोगकर्ता सामग्री और चिकित्सा पाठ अपरिवर्तित हैं।",
      "केवळ निवडक इंटरफेस लेबले अनुवादित आहेत. वापरकर्ता मजकूर आणि वैद्यकीय मजकूर बदललेला नाही.",
    ],
  Retry: ["फिर कोशिश करें", "पुन्हा प्रयत्न करा"],
};
const translate = (locale: Locale, key: string): string =>
  locale === "en"
    ? key
    : ((Object.hasOwn(dictionary, key)
        ? dictionary[key]?.[locale === "hi" ? 0 : 1]
        : undefined) ?? key);
type State = {
  scope: string;
  language: Locale;
  pending: boolean;
  error: string;
};
type LocaleContextValue = {
  language: Locale;
  t: (key: string) => string;
  pending: boolean;
  error: string;
  switchLanguage: (v: Locale) => Promise<void>;
  retry: () => void;
};
const LocaleContext = createContext<LocaleContextValue>({
  language: "en",
  t: (x) => x,
  pending: false,
  error: "",
  switchLanguage: async () => {},
  retry: () => {},
});
export const useLocale = () => useContext(LocaleContext);
export const dateLocale = (language: Locale) =>
  language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-IN";
export function LocaleProvider({
  api,
  user,
  authLoading,
  children,
}: {
  api: Api;
  user: Account;
  authLoading: boolean;
  children: ReactNode;
}) {
  const [publicLanguage, setPublic] = useState<Locale>(getPublic),
    [state, setState] = useState<State>({
      scope: "initial",
      language: "en",
      pending: false,
      error: "",
    }),
    [retryKey, retry] = useState(0);
  const scope = authLoading
    ? "loading"
    : user?.isDemo
      ? "demo:" + String(user.id)
      : user
        ? "non-demo:" + String(user.id)
        : "public";
  const active = useRef(scope);
  active.current = scope;
  const request = useRef(0);
  const server = scope.startsWith("demo:");
  const current = state.scope === scope ? state : null;
  const language = server
    ? (current?.language ?? "en")
    : scope === "public"
      ? publicLanguage
      : "en";
  const pending = server ? !current || current.pending : false;
  useEffect(() => {
    const n = ++request.current;
    if (!server) return;
    setState({ scope, language: "en", pending: true, error: "" });
    api<{ language: Locale }>("/ui-preferences")
      .then((result) => {
        if (n === request.current && active.current === scope) {
          if (!valid(result.language)) throw Error("Invalid preference");
          setState({
            scope,
            language: result.language,
            pending: false,
            error: "",
          });
        }
      })
      .catch(() => {
        if (n === request.current && active.current === scope)
          setState({
            scope,
            language: "en",
            pending: false,
            error: "Language preference unavailable. Try again.",
          });
      });
    return () => {
      request.current++;
    };
  }, [api, scope, server, retryKey]);
  useEffect(() => {
    document.documentElement.lang = language;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [language]);
  async function switchLanguage(next: Locale) {
    if (!valid(next) || scope === "loading" || pending) return;
    if (scope === "public") {
      setPublic(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {}
      return;
    }
    if (!server) return;
    const n = ++request.current;
    setState({ scope, language, pending: true, error: "" });
    try {
      const result = await api<{ language: Locale }>(
        "/ui-preferences",
        "PATCH",
        { language: next },
      );
      if (!valid(result.language)) throw Error("Invalid preference");
      if (n === request.current && active.current === scope)
        setState({
          scope,
          language: result.language,
          pending: false,
          error: "",
        });
    } catch {
      if (n === request.current && active.current === scope)
        setState({
          scope,
          language,
          pending: false,
          error: "Could not save language. Please try again.",
        });
    }
  }
  return (
    <LocaleContext.Provider
      value={{
        language,
        t: (key) => translate(language, key),
        pending:
          pending || scope === "loading" || scope.startsWith("non-demo:"),
        error: current?.error ?? "",
        switchLanguage,
        retry: () => retry((k) => k + 1),
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}
export function LanguageSelector() {
  const { language, t, pending, error, switchLanguage, retry } = useLocale();
  return (
    <div className="locale-bar">
      <div className="locale-control">
        <label htmlFor="medisync-ui-language">{t("Language")}</label>
        <select
          id="medisync-ui-language"
          aria-label={t("Language")}
          value={language}
          disabled={pending}
          onChange={(e) => void switchLanguage(e.target.value as Locale)}
        >
          <option value="en" lang="en">
            English
          </option>
          <option value="hi" lang="hi">
            हिन्दी
          </option>
          <option value="mr" lang="mr">
            मराठी
          </option>
        </select>
        {error && (
          <>
            <span role="alert">{t(error)}</span>
            <button type="button" onClick={retry}>
              {t("Retry")}
            </button>
          </>
        )}
      </div>
      {language !== "en" && (
        <small>
          {t(
            "Only selected interface labels are translated. User content and clinical text remain unchanged.",
          )}
        </small>
      )}
    </div>
  );
}

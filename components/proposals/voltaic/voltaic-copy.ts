/**
 * Voltaic — EN / Hindi copy.
 * Dynamic values (names, amounts, quantities) stay out of this file.
 */

export type VoltaicLang = "en" | "hi";

export function getVoltaicCopy(lang: VoltaicLang) {
  const hi = lang === "hi";

  return {
    print: {
      downloadPdf: hi ? "PDF डाउनलोड" : "Download PDF",
      preparing: hi ? "PDF तैयार हो रही है…" : "Preparing PDF…",
      pdfFailed: hi
        ? "PDF नहीं बन सकी। कृपया दोबारा कोशिश करें।"
        : "Could not create PDF. Please try again.",
      pdfReadyTitle: hi ? "PDF तैयार है" : "Your PDF is ready",
      pdfReadyBody: hi
        ? "सेव करने के लिए Share दबाएँ, फिर “Save to Files” चुनें।"
        : "Tap Share, then choose Save to Files.",
      pdfReadyShare: hi ? "Share" : "Share",
      pdfSharing: hi ? "खुल रहा है…" : "Opening…",
      pdfReadyClose: hi ? "बंद करें" : "Close",
      langEn: "EN",
      langHi: "हिंदी",
      langAria: hi ? "भाषा चुनें" : "Choose language",
      loading: hi ? "प्रस्ताव लोड हो रहा है…" : "Loading proposal…",
      series: hi ? "इंजीनियरिंग डोज़ियर" : "Engineering dossier",
    },

    sheet: {
      client: hi ? "ग्राहक" : "Client",
      project: hi ? "परियोजना" : "Project",
      sheetNo: hi ? "शीट" : "Sheet",
      rev: hi ? "रिव" : "Rev",
      date: hi ? "दिनांक" : "Date",
      scale: hi ? "स्केल" : "Scale",
      drawn: hi ? "तैयार" : "Drawn",
      nts: hi ? "मापानुसार नहीं" : "NTS",
      status: hi ? "प्रस्ताव हेतु जारी" : "Issued for proposal",
    },

    cover: {
      docType: hi ? "सोलर पीवी — इंजीनियरिंग डोज़ियर" : "Solar PV — engineering dossier",
      preparedFor: hi ? "के लिए तैयार" : "Prepared for",
      title1: hi ? "आपकी छत," : "Your roof,",
      title2: hi ? "सोलर के लिए तैयार योजना।" : "planned for solar.",
      lead: hi
        ? "प्रस्तावित सिस्टम, उपकरण और प्रारंभिक ड्रॉइंग देखें। अंतिम डिज़ाइन साइट सर्वे और स्वीकृत उपकरण सूची के बाद तय होगा।"
        : "Review the proposed system, equipment and planning drawings. The final design follows the site survey and approved equipment schedule.",
      contents: hi ? "इस डोज़ियर में" : "Inside this dossier",
      capacity: hi ? "संयंत्र क्षमता" : "Plant capacity",
      modules: hi ? "मॉड्यूल" : "Modules",
      annual: hi ? "वार्षिक उत्पादन" : "Annual generation",
      payback: hi ? "पेबैक" : "Payback",
      sections: [
        hi ? "सोलर का तर्क" : "The case for solar",
        hi ? "निवेश और रिटर्न" : "Investment & returns",
        hi ? "ऐरे और संरचना डिज़ाइन" : "Array & structural design",
        hi ? "विद्युत डिज़ाइन (SLD)" : "Electrical design (SLD)",
        hi ? "सामग्री सूची — मुख्य उपकरण" : "Bill of materials — major plant",
        hi ? "सामग्री सूची — BOS" : "Bill of materials — BOS",
        hi ? "गुणवत्ता और कमीशनिंग" : "Quality & commissioning",
        hi ? "उत्पादन पूर्वानुमान" : "Generation forecast",
        hi ? "नियम, AMC और दस्तावेज़" : "Terms, AMC & documents",
      ],
    },

    why: {
      sheet: hi ? "सोलर का तर्क" : "The case for solar",
      title: hi ? "अपनी छत पर बिजली बनाएँ।" : "Make electricity on your roof.",
      lead: hi
        ? "रूफटॉप सोलर ग्रिड से खरीदी जाने वाली बिजली कम कर सकता है। बचत उपयोग, उत्पादन और लागू टैरिफ पर निर्भर है।"
        : "Rooftop solar can reduce grid purchases. Savings depend on consumption, generation and the applicable tariff.",
      cards: [
        {
          k: "01",
          t: hi ? "कम ग्रिड खपत" : "Lower grid purchases",
          d: hi
            ? "नेट मीटर ग्रिड से ली गई और ग्रिड को भेजी गई बिजली दर्ज करता है। अतिरिक्त बिजली का क्रेडिट लागू बिलिंग नियमों पर निर्भर है।"
            : "The net meter records grid imports and exports. Export credits depend on the applicable billing rules.",
        },
        {
          k: "02",
          t: hi ? "टैरिफ बढ़ोतरी से सुरक्षा" : "A hedge against tariff hikes",
          d: hi
            ? "अगर ग्रिड की दर बढ़ती है, तो साइट पर उपयोग की गई सोलर बिजली से अधिक बचत हो सकती है।"
            : "If grid tariffs rise, solar energy you use on site can offset more of your bill.",
        },
        {
          k: "03",
          t: hi ? "छत का उपयोग" : "A productive use of roof space",
          d: hi
            ? "पैनल लेआउट पहुँच, छाया और छत की क्षमता की जाँच के बाद तय होगा।"
            : "The panel layout is planned around roof capacity, access and shading.",
        },
        {
          k: "04",
          t: hi ? "उपकरण की वारंटी" : "Equipment warranty",
          d: hi
            ? "उत्पाद और प्रदर्शन वारंटी चुने हुए मॉडल और लिखित निर्माता शर्तों के अनुसार हैं।"
            : "Product and performance coverage follows the selected models’ written warranty terms.",
        },
      ],
      mythTitle: hi ? "जो अक्सर पूछा जाता है" : "What people ask us first",
      myths: [
        {
          q: hi ? "बादल या बारिश में?" : "What about clouds and monsoon?",
          a: hi
            ? "उत्पादन घटता है, रुकता नहीं। वार्षिक अनुमान में मानसून पहले से शामिल है।"
            : "Output dips, it does not stop. The annual estimate already accounts for monsoon months.",
        },
        {
          q: hi ? "छत को नुकसान?" : "Will it damage the roof?",
          a: hi
            ? "माउंटिंग, भार और वॉटरप्रूफिंग का तरीका साइट पर छत की जाँच के बाद तय होता है।"
            : "Roof inspection informs the mounting method, load checks and waterproofing details.",
        },
        {
          q: hi ? "सफ़ाई कितनी?" : "How much cleaning?",
          a: hi
            ? "महीने में एक बार पानी से धुलाई काफी है। हम पहले साल इसमें मदद करते हैं।"
            : "A water rinse about once a month is enough. We cover it in the first year of service.",
        },
      ],
    },

    econ: {
      sheet: hi ? "निवेश और रिटर्न" : "Investment & returns",
      title: hi ? "पैसा कहाँ जाता है, कहाँ से लौटता है।" : "Where the money goes, and how it returns.",
      gross: hi ? "कुल संयंत्र लागत" : "Gross plant cost",
      subsidy: hi ? "पीएम सूर्य घर सब्सिडी" : "PM Surya Ghar subsidy",
      net: hi ? "आपका शुद्ध निवेश" : "Your net investment",
      monthly: hi ? "मासिक बचत" : "Monthly saving",
      payback: hi ? "पेबैक अवधि" : "Payback period",
      lifetime: hi ? "25-वर्ष लाभ" : "25-year gain",
      yrs: hi ? "वर्ष" : "yrs",
      emiTitle: hi ? "फाइनेंसिंग विकल्प" : "Financing options",
      emiLead: (pct: string) =>
        hi
          ? `शुद्ध लागत पर अनुमानित EMI (~${pct}% वार्षिक)। अंतिम दर बैंक/NBFC तय करता है।`
          : `Estimated EMI on the net cost (~${pct}% p.a.). Final rate rests with the lender.`,
      tenure: hi ? "अवधि" : "Tenure",
      emi: hi ? "मासिक EMI" : "Monthly EMI",
      interest: hi ? "कुल ब्याज" : "Total interest",
      yearLabel: (y: number) => (hi ? `${y}-वर्ष ऋण` : `${y}-Year loan`),
      projTitle: hi ? "25 वर्ष की संचयी बचत" : "Cumulative saving over 25 years",
      projNote: hi
        ? "6% वार्षिक टैरिफ वृद्धि और 0.55% उत्पादन ह्रास मानकर; O&M, उपकरण बदलने और फाइनेंस लागत को छोड़कर।"
        : "Assumes 6% annual tariff escalation and 0.55% generation degradation; excludes O&M, replacement and finance costs.",
      breakEven: hi ? "पेबैक" : "Payback",
      brandCompare: hi ? "ब्रांड तुलना" : "Brand comparison",
      brandTrack: hi ? "ट्रैक" : "Track",
      brandDcr: "DCR",
      brandNonDcr: "Non-DCR",
      brandCompareSub: (kw: number, track: "dcr" | "non_dcr") =>
        hi
          ? `${kw} kW · ${track === "non_dcr" ? "Non-DCR" : "DCR"} संयंत्र लागत`
          : `${kw} kW · ${track === "non_dcr" ? "Non-DCR" : "DCR"} plant gross`,
      equipTitle: hi ? "प्रस्तावित उपकरण" : "Quoted equipment",
      equipPanel: hi ? "पैनल" : "Panels",
      equipInverter: hi ? "इन्वर्टर" : "Inverter",
      equipWire: hi ? "DC / AC केबल" : "DC / AC cable",
      equipProtection: hi ? "ACDB / DCDB" : "ACDB / DCDB",
    },

    bill: {
      sheet: hi ? "बिल विश्लेषण" : "Bill analysis",
      title: hi ? "आपके पिछले 12 महीने।" : "Your last twelve months.",
      lead: hi
        ? "उपलब्ध मासिक खपत और बिल का सारांश। अनुमानित राशियाँ अलग चिन्हित हैं।"
        : "A summary of available monthly consumption and bills. Estimated amounts are marked.",
      month: hi ? "माह" : "Month",
      units: hi ? "यूनिट" : "Units",
      energy: hi ? "ऊर्जा" : "Energy",
      fixed: hi ? "फिक्स्ड" : "Fixed",
      duty: hi ? "ड्यूटी और अन्य शुल्क" : "Duty & other charges",
      total: hi ? "नेट बिल" : "Net bill",
      yearTotal: hi ? "वार्षिक कुल" : "Annual total",
      summerNote: hi ? "गर्मी का उछाल" : "Summer peak",
    },

    array: {
      sheet: hi ? "ऐरे और संरचना डिज़ाइन" : "Array & structural design",
      title: hi ? "छत पर क्या-क्या लगता है।" : "What actually goes on the roof.",
      lead: hi
        ? "प्रारंभिक माउंटिंग सेक्शन और पवन भार के मान। अंतिम सामग्री, दूरी और फास्टनर साइट की जाँच से तय होंगे।"
        : "Illustrative mounting section and wind case. Final materials, clearances and fasteners follow site verification.",
      assembly: hi ? "असेंबली सेक्शन" : "Assembly section",
      geometry: hi ? "टिल्ट, पंक्ति दूरी और पवन भार" : "Tilt, row pitch & wind case",
      stack: {
        module: hi ? "पीवी मॉड्यूल" : "PV module",
        moduleNote: hi ? "एंटी-रिफ्लेक्टिव ग्लास" : "Anti-reflective glass",
        clamp: hi ? "मिड / एंड क्लैम्प" : "Mid / end clamp",
        clampNote: hi ? "SS 304 फास्टनर" : "SS 304 fastener",
        rail: hi ? "माउंटिंग रेल" : "Mounting rail",
        railNote: hi ? "एल्युमिनियम एक्सट्रूज़न" : "Aluminium extrusion",
        leg: hi ? "सपोर्ट लेग" : "Support leg",
        legNote: hi ? "हॉट-डिप गैल्वनाइज़्ड" : "Hot-dip galvanized",
        base: hi ? "बेस प्लेट + एंकर" : "Base plate + anchor",
        baseNote: hi ? "सील्ड पेनिट्रेशन" : "Sealed penetration",
        slab: hi ? "RCC छत" : "RCC slab",
        slabNote: hi ? "मौजूदा संरचना" : "Existing structure",
        title: hi ? "माउंटिंग असेंबली" : "Mounting assembly",
        scale: hi ? "मापानुसार नहीं" : "Not to scale",
      },
      geom: {
        tilt: hi ? "ऐरे टिल्ट" : "Array tilt",
        pitch: hi ? "पंक्ति दूरी" : "Row pitch",
        clearance: hi ? "क्लियरेंस" : "Clearance",
        wind: hi ? "अनुमानित पवन" : "Assumed wind",
        uplift: hi ? "प्रति मॉड्यूल अपलिफ्ट" : "Uplift / module",
        south: hi ? "दक्षिण" : "South",
        shadow: hi ? "शीत-संक्रांति छाया" : "Winter shadow",
        title: hi ? "ऐरे ज्यामिति" : "Array geometry",
      },
      specTitle: hi ? "डिज़ाइन आधार" : "Design basis",
      specs: {
        lat: hi ? "साइट अक्षांश" : "Site latitude",
        tilt: hi ? "प्रस्तावित झुकाव" : "Proposed tilt",
        azimuth: hi ? "अज़ीमथ" : "Azimuth",
        area: hi ? "कुल पैनल सतह" : "Combined panel surface",
        wind: hi ? "उदाहरण पवन गति" : "Illustrative wind speed",
        pressure: hi ? "उदाहरण पवन दाब" : "Illustrative wind pressure",
        anchor: hi ? "एंकरिंग" : "Anchoring",
        pitch: hi ? "पंक्ति दूरी" : "Row pitch",
      },
      whyTitle: hi ? "यह टिल्ट क्यों" : "Why this tilt",
    },

    elec: {
      sheet: hi ? "विद्युत डिज़ाइन" : "Electrical design",
      title: hi ? "सिंगल-लाइन डायग्राम।" : "The single-line diagram.",
      lead: hi
        ? "चुने हुए उपकरण पर आधारित प्रारंभिक स्ट्रिंग और ग्रिड कनेक्शन। स्थापना से पहले साइट SLD की समीक्षा होगी।"
        : "Preliminary string and grid connection plan for the selected equipment. The site SLD is reviewed before installation.",
      stringTitle: hi ? "स्ट्रिंग साइज़िंग गणना" : "String sizing calculation",
      stringLead: (min: number, max: number) =>
        hi
          ? `सबसे ठंडी सुबह Voc बढ़ता है और सबसे गर्म दोपहर Vmp घटता है। स्ट्रिंग की लंबाई इन्हीं दो सीमाओं के बीच रखी जाती है (${min}–${max} मॉड्यूल)।`
          : `Voc rises on the coldest morning and Vmp falls on the hottest afternoon. String length is chosen to stay between those limits (${min}–${max} modules).`,
      cableTitle: hi ? "केबल शेड्यूल" : "Cable schedule",
      testNote: hi
        ? "केबल और AC वोल्टेज के मान प्लानिंग अनुमान हैं। साइट माप कमीशनिंग रिपोर्ट में दर्ज होते हैं।"
        : "Cable and AC voltage values use planning assumptions. Site measurements follow in the commissioning report.",
      cols: {
        param: hi ? "पैरामीटर" : "Parameter",
        value: hi ? "मान" : "Value",
        basis: hi ? "आधार" : "Basis",
        ref: hi ? "संदर्भ" : "Ref",
        from: hi ? "से" : "From",
        to: hi ? "तक" : "To",
        cores: hi ? "कोर" : "Cores",
        size: hi ? "साइज़" : "Size",
        length: hi ? "लंबाई" : "Length",
        current: hi ? "धारा" : "Current",
        vd: hi ? "वोल्टेज ड्रॉप" : "Volt drop",
        method: hi ? "विधि" : "Method",
      },
      params: {
        vocStc: hi ? "मॉड्यूल Voc (STC)" : "Module Voc (STC)",
        vocCold: (t: number) => (hi ? `Voc @ ${t} °C (ठंडा)` : `Voc @ ${t} °C (cold)`),
        vmpHot: (t: number) => (hi ? `Vmp @ ${t} °C (गर्म)` : `Vmp @ ${t} °C (hot)`),
        maxDc: hi ? "इन्वर्टर अधिकतम DC" : "Inverter max DC",
        perString: hi ? "मॉड्यूल प्रति स्ट्रिंग" : "Modules per string",
        strings: hi ? "स्ट्रिंग संख्या" : "String count",
        stringVoc: hi ? "स्ट्रिंग Voc (ठंडा)" : "String Voc (cold)",
        headroom: hi ? "इन्वर्टर DC वोल्टेज मार्जिन" : "Inverter DC voltage headroom",
        tempCoeff: hi ? "तापमान गुणांक" : "Temp coefficient",
      },
      sld: {
        title: hi ? "सिंगल-लाइन डायग्राम" : "Single-line diagram",
        array: hi ? "पीवी ऐरे" : "PV array",
        string: hi ? "स्ट्रिंग" : "String",
        isolator: hi ? "DC आइसोलेटर" : "DC isolator",
        dcdb: "DCDB",
        fuse: hi ? "फ्यूज़" : "Fuse",
        spd: "SPD",
        inverter: hi ? "इन्वर्टर" : "Inverter",
        acdb: "ACDB",
        mcb: "MCB",
        rcd: "SPD",
        meter: hi ? "नेट मीटर" : "Net meter",
        grid: hi ? "ग्रिड" : "Grid",
        loads: hi ? "घर का लोड" : "House loads",
        earth: hi ? "अर्थ" : "Earth",
        la: hi ? "लाइटनिंग अरेस्टर" : "Lightning arrester",
        dcSide: hi ? "DC पक्ष" : "DC side",
        acSide: hi ? "AC पक्ष" : "AC side",
      },
    },

    bom: {
      sheetMajor: hi ? "सामग्री सूची — मुख्य उपकरण" : "Bill of materials — major plant",
      sheetBos: hi ? "सामग्री सूची — बैलेंस ऑफ सिस्टम" : "Bill of materials — balance of system",
      titleMajor: hi ? "जो बिजली बनाता और थामे रखता है।" : "What generates, and what holds it up.",
      titleBos: hi ? "वह सब जो अक्सर छिपा दिया जाता है।" : "Everything most quotes leave unlisted.",
      leadMajor: hi
        ? "हर लाइन पर मेक, स्पेसिफिकेशन, मात्रा, जिस मानक पर खरीदा गया है और वारंटी — बदलाव होने पर पहले सूचित किया जाता है।"
        : "Every line carries make, specification, quantity, the standard it is bought against, and its warranty. Any substitution is told to you first.",
      leadBos: hi
        ? "कनेक्टर, अर्थिंग, सुरक्षा उपकरण और दस्तावेज़ — सिस्टम की उम्र और सुरक्षा इन्हीं पर टिकी है।"
        : "Connectors, earthing, protection and documentation. The life and safety of the system rest on exactly these parts.",
      cols: {
        ref: hi ? "क्र." : "Ref",
        item: hi ? "सामग्री" : "Item",
        make: hi ? "मेक" : "Make",
        spec: hi ? "विवरण" : "Specification",
        qty: hi ? "मात्रा" : "Qty",
        standard: hi ? "मानक" : "Standard",
        warranty: hi ? "वारंटी" : "Warranty",
      },
      subNote: hi ? "क्यों मायने रखता है" : "Why it matters",
      datasheetTitle: hi ? "मुख्य डेटाशीट पैरामीटर" : "Key datasheet parameters",
      moduleCol: hi ? "पीवी मॉड्यूल" : "PV module",
      inverterCol: hi ? "स्ट्रिंग इन्वर्टर" : "String inverter",
      ds: {
        voc: hi ? "ओपन-सर्किट वोल्टेज (Voc)" : "Open-circuit voltage (Voc)",
        vmp: hi ? "अधिकतम पावर वोल्टेज (Vmp)" : "Max-power voltage (Vmp)",
        isc: hi ? "शॉर्ट-सर्किट धारा (Isc)" : "Short-circuit current (Isc)",
        imp: hi ? "अधिकतम पावर धारा (Imp)" : "Max-power current (Imp)",
        tempCoeff: hi ? "Voc तापमान गुणांक" : "Voc temperature coefficient",
        eff: hi ? "मॉड्यूल दक्षता" : "Module efficiency",
        degradation: hi ? "पावर वारंटी · ह्रास सीमा" : "Power warranty · degradation limits",
        cells: hi ? "सेल विन्यास" : "Cell configuration",
        acOut: hi ? "AC आउटपुट" : "AC output",
        mppt: hi ? "MPPT ट्रैकर" : "MPPT trackers",
        mpptRange: hi ? "MPPT वोल्टेज रेंज" : "MPPT voltage range",
        maxDc: hi ? "अधिकतम DC इनपुट" : "Max DC input",
        peakEff: hi ? "अधिकतम दक्षता" : "Peak efficiency",
        protection: hi ? "सुरक्षा श्रेणी" : "Protection class",
        islanding: hi ? "एंटी-आइलैंडिंग" : "Anti-islanding",
        monitoring: hi ? "मॉनिटरिंग" : "Monitoring",
      },
      dsNote: hi
        ? "अंतिम ब्रांड की डेटाशीट के अनुसार मान थोड़े भिन्न हो सकते हैं; ऑर्डर से पहले पुष्टि की जाती है।"
        : "Values follow the final selected make's datasheet and are confirmed before ordering.",
    },

    quality: {
      sheet: hi ? "गुणवत्ता और कमीशनिंग" : "Quality & commissioning",
      title: hi ? "हैंडओवर से पहले हर जाँच।" : "Every check before handover.",
      lead: hi
        ? "IS/IEC 62446 के अनुसार परीक्षण। मापे गए मान कमीशनिंग रिपोर्ट में दर्ज होते हैं जो आपको सौंपी जाती है।"
        : "Testing follows IS/IEC 62446. Measured values are recorded in the commissioning report handed to you.",
      cols: {
        ref: hi ? "क्र." : "Ref",
        test: hi ? "परीक्षण" : "Test",
        method: hi ? "विधि" : "Method",
        acceptance: hi ? "स्वीकृति मानदंड" : "Acceptance",
      },
      handoverTitle: hi ? "हैंडओवर पर आपको क्या मिलता है" : "What you receive at handover",
      handover: [
        hi ? "कमीशनिंग रिपोर्ट (मापे गए मान सहित)" : "Commissioning report with measured values",
        hi ? "अंतिम सिंगल-लाइन डायग्राम" : "As-built single-line diagram",
        hi ? "मॉड्यूल और इन्वर्टर सीरियल सूची" : "Module and inverter serial list",
        hi ? "वारंटी दस्तावेज़ और डेटाशीट" : "Warranty certificates and datasheets",
        hi ? "अर्थ प्रतिरोध परीक्षण रिपोर्ट" : "Earth resistance test report",
        hi ? "नेट-मीटर और DISCOM स्वीकृति" : "Net-meter and DISCOM approval",
      ],
      standardsTitle: hi ? "लागू मानक" : "Standards applied",
      serviceTitle: hi ? "सेवा अनुसूची" : "Service schedule",
      serviceCols: {
        when: hi ? "कब" : "When",
        work: hi ? "कार्य" : "Work",
      },
      service: [
        {
          when: hi ? "मासिक" : "Monthly",
          work: hi
            ? "मॉड्यूल की पानी से सफ़ाई · जनरेशन ऐप में जाँच"
            : "Water rinse of modules · check generation in the app",
        },
        {
          when: hi ? "तिमाही (वर्ष 1)" : "Quarterly (year 1)",
          work: hi
            ? "टर्मिनल टाइटनेस · स्ट्रक्चर बोल्ट · केबल टाई जाँच"
            : "Terminal tightness · structure bolts · cable tie inspection",
        },
        {
          when: hi ? "वार्षिक" : "Annual",
          work: hi
            ? "अर्थ प्रतिरोध मापन · SPD स्थिति · इन्वर्टर एरर लॉग"
            : "Earth resistance measurement · SPD status · inverter error log",
        },
        {
          when: hi ? "मानसून से पहले" : "Pre-monsoon",
          work: hi
            ? "एनक्लोज़र सीलिंग · वॉटरप्रूफिंग और ड्रेनेज जाँच"
            : "Enclosure sealing · waterproofing and drainage check",
        },
      ],
    },

    gen: {
      sheet: hi ? "उत्पादन पूर्वानुमान" : "Generation forecast",
      title: hi ? "साल भर, महीने दर महीने।" : "Month by month, across the year.",
      lead: hi
        ? "वार्षिक अनुमान को मध्य भारत के सामान्य मौसमी पैटर्न से महीनों में बाँटा गया है।"
        : "The annual estimate is distributed using a Central India seasonal planning profile.",
      units: hi ? "यूनिट" : "units",
      annual: hi ? "वार्षिक" : "Annual",
      daily: hi ? "औसत दैनिक" : "Avg daily",
      best: hi ? "सर्वोत्तम माह" : "Best month",
      basisTitle: hi ? "गणना का आधार" : "Calculation basis",
      basis: {
        dc: hi ? "DC क्षमता" : "DC capacity",
        psh: hi ? "पीक सन आवर्स" : "Peak sun hours",
        pr: hi ? "परफॉर्मेंस रेशियो" : "Performance ratio",
        yield: hi ? "विशिष्ट यील्ड" : "Specific yield",
        coverage: hi ? "लोड कवरेज" : "Load coverage",
        degradation: hi ? "वार्षिक ह्रास" : "Annual degradation",
      },
    },

    impact: {
      sheet: hi ? "पर्यावरणीय प्रभाव" : "Environmental impact",
      title: hi ? "25 वर्षों में आपका योगदान।" : "What this adds up to in 25 years.",
      co2: hi ? "CO₂ रोका गया" : "CO₂ avoided",
      trees: hi ? "25-वर्ष स्वच्छ ऊर्जा" : "25-year clean energy",
      tons: hi ? "टन" : "tonnes",
      note: hi
        ? "0.82 kg CO₂/kWh और 0.55% वार्षिक उत्पादन ह्रास पर आधारित अनुमान।"
        : "Estimated using 0.82 kg CO₂/kWh and 0.55% annual generation degradation.",
    },

    exec: {
      sheet: hi ? "निष्पादन और भुगतान" : "Execution & payment",
      title: hi ? "साइन से चालू होने तक।" : "From signature to switch-on.",
      lead: hi
        ? "हर चरण की जिम्मेदारी हमारी टीम की है — DISCOM की फाइल सहित।"
        : "Each stage is owned by our team, including the DISCOM paperwork.",
      payTitle: hi ? "भुगतान चरण" : "Payment stages",
      bankTitle: hi ? "बैंक विवरण" : "Bank details",
      accountName: hi ? "खाता नाम" : "Account name",
      account: hi ? "खाता संख्या" : "Account no.",
      ifsc: "IFSC",
      branch: hi ? "शाखा" : "Branch",
      upi: "UPI",
      qr: hi ? "भुगतान QR" : "Payment QR",
    },

    terms: {
      sheet: hi ? "नियम और दस्तावेज़" : "Terms & documents",
      sheetAmc: hi ? "AMC और कार्य-सीमा" : "AMC & scope",
      title: hi ? "शर्तें, साफ़ शब्दों में।" : "The terms, in plain words.",
      titleAmc: hi ? "AMC, कार्य-सीमा और वारंटी।" : "Scope, AMC, and warranty.",
      conditions: hi ? "नियम व शर्तें" : "Terms & conditions",
      documents: hi ? "आवश्यक दस्तावेज़" : "Documents required",
      warranty: hi ? "वारंटी सार" : "Warranty summary",
      item: hi ? "मद" : "Item",
      duration: hi ? "अवधि" : "Duration",
      by: hi ? "द्वारा" : "By",
      amc: hi ? "रखरखाव" : "Maintenance",
      amcObjective: hi ? "AMC का उद्देश्य" : "AMC objective",
      amcScope: hi ? "AMC — हमारा दायरा" : "AMC — our scope",
      clientScope: hi ? "ग्राहक का दायरा" : "Client scope",
      amcCost: hi ? "AMC शुल्क" : "AMC cost",
      amcTerms: hi ? "AMC शर्तें" : "AMC terms",
    },

    closing: {
      sheet: hi ? "स्वीकृति" : "Acceptance",
      title1: hi ? "काम शुरू करने के" : "Ready when",
      title2: hi ? "लिए तैयार।" : "you are.",
      lead: hi
        ? "उपलब्ध ग्राहक डेटा और स्पष्ट डिज़ाइन मान्यताओं से तैयार। अंतिम साइट सर्वे और स्वीकृत डेटाशीट के बाद डिज़ाइन फ्रीज़ होगा।"
        : "Prepared from the available customer data and stated design assumptions. The design is frozen after the final site survey and approved datasheets.",
      units: hi ? "यूनिट / वर्ष" : "units / year",
      saved: hi ? "बचत / वर्ष" : "saved / year",
      wealth: hi ? "25-वर्ष लाभ" : "25-year gain",
      cta: hi ? "आइए शुरू करें" : "Let's begin",
      validity: hi
        ? "यह प्रस्ताव जारी होने की तिथि से 30 दिनों तक वैध है। सामग्री की उपलब्धता के अनुसार दरें बदल सकती हैं।"
        : "This proposal is valid for 30 days from the date of issue. Rates may change with material availability.",
      signOff: hi ? "आपके सोलर पार्टनर" : "Your solar partner",
      gstin: "GSTIN",
      phone: hi ? "फ़ोन" : "Phone",
      email: hi ? "ईमेल" : "Email",
      web: hi ? "वेब" : "Web",
    },
  };
}

export type VoltaicCopy = ReturnType<typeof getVoltaicCopy>;

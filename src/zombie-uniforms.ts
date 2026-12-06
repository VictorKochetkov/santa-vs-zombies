import { cloth, fleece, plain, type Outfit, type Section } from "./character-surface";

type Uniform = {
  hockeyStick?: true;
  shovel?: (mesh: Outfit) => void;
  sleeveColor: string;
  trousers: string;
  jacket: (mesh: Outfit) => void;
  headwear: (mesh: Outfit) => void;
  sleeve: (mesh: Outfit) => void;
  forearm?: (mesh: Outfit) => void;
  boot?: (mesh: Outfit) => void;
  shin?: (mesh: Outfit) => void;
};

function jacket(mesh: Outfit, color: string, hem: number, full = false) {
  const shape: Section[] = [
    [hem,.198,.132,-.016],[hem+.038,.201,.135,-.016],[.045,.173,.129],
    [.186,.165,.129],[.32,.194,.145,-.013],[.418,.218,.14,-.024],
    [.462,.203,.124,-.026],[.49,.129,.097],[.507,.066,.059,.006],
  ];
  if (full) for (const section of shape) { section[1] *= 1.08; section[2] *= 1.12; }
  mesh.panel(0,shape,null,color,cloth,{sides:28,wrinkles:.043,frayedHem:.026});
  mesh.panel(0,[[.472,.064,.06,.025],[.509,.071,.061,.041],[.555,.066,.059,.055]],
    null,"#928979",plain);
}

const navy = "#304768", charcoal = "#343e43", linen = "#ebe6d3", brass = "#edc66a", lime = "#dfec64";
export function courier(variant: number): Uniform {
  const shell = ["#378f9d","#416cab","#328779"][variant];
  const bag = ["#eb6354","#ef963e","#dd5064"][variant];
  const trim = "#323e49";
  return {
    sleeveColor: shell, trousers: "#434b58",
    jacket(mesh) {
      jacket(mesh,shell,-.14);
      // The insulated box stands above the shoulders and has a visible lid from overhead.
      mesh.panel(0,[[-.035,.194,.126,-.239],[.006,.222,.145,-.245],
        [.418,.222,.145,-.245],[.457,.216,.141,-.245]],null,bag,plain,{boxiness:.26});
      mesh.panel(0,[[.402,.225,.149,-.245],[.435,.227,.15,-.245]],null,trim,plain,{boxiness:.26});
      mesh.panel(0,[[.434,.229,.15,-.245],[.49,.227,.149,-.245],[.501,.211,.138,-.245]],
        null,bag,plain,{boxiness:.25});
      mesh.panel(0,[[.501,.079,.065,-.25],[.504,.079,.065,-.25]],null,linen,plain,{boxiness:.25});
      for (const side of [-1,1]) mesh.panel(0,[[.01,.028,.02,.108,side*.12],
        [.26,.034,.023,.121,side*.123],[.425,.033,.031,.087,side*.148],
        [.476,.031,.097,-.02,side*.131]],null,trim,cloth);
    },
    headwear(mesh) {
      mesh.panel(0,[[.096,.125,.129],[.14,.135,.137],[.199,.122,.125],
        [.228,.072,.077]],null,shell,cloth);
      mesh.panel(0,[[.092,.104,.092,.098],[.111,.128,.112,.104],[.125,.103,.086,.084]],null,bag,plain);
    },
    sleeve(mesh) {
      mesh.panel(0,[[-.167,.078,.079],[-.115,.08,.081]],null,bag,cloth);
    },
  };
}

export function groundskeeper(variant: number): Uniform {
  const coat = ["#39576a","#456563","#445d79"][variant];
  const fur = ["#817569","#6a6259","#938778"][variant];
  const shovel = ["#cf5140","#c06837","#a94739"][variant];
  return {
    sleeveColor: coat, trousers: "#48535a",
    jacket(mesh) {
      jacket(mesh,coat,-.27,true);
      mesh.panel(0,[[.335,.218,.173,-.019],[.41,.242,.169,-.024],[.467,.213,.147,-.023],
        [.493,.127,.106]],null,"#639292",cloth);
      mesh.panel(0,[[.322,.221,.174,-.02],[.348,.225,.175,-.02]],null,"#cad3c2",plain);
      mesh.panel(0,[[.447,.146,.114],[.483,.136,.111],[.52,.083,.086]],null,fur,fleece);
    },
    shovel(mesh) {
      mesh.panel(0,[[-.55,.021,.022],[.47,.021,.022]],null,"#bb956e",plain,{sides:12});
      mesh.panel(0,[[.418,.043,.034],[.50,.049,.036]],null,shovel,plain);
      // The broad heel, parallel sides and straight wear strip are visible from either face.
      mesh.panel(0,[[.469,.194,.024],[.491,.213,.027],[.63,.219,.023,.013],
        [.858,.221,.015,.048]],null,shovel,plain,{boxiness:.26,wrinkles:0});
      for (const side of [-1,1]) {
        mesh.panel(side*.206,[[.484,.012,.048,.024],[.558,.016,.051,.035],
          [.73,.014,.034,.041],[.854,.014,.015,.049]],null,shovel,plain,{boxiness:.45});
      }
      for (const rib of [-.11,0,.11]) {
        mesh.panel(rib,[[.496,.01,.01,-.025],[.62,.012,.012,-.014],[.813,.009,.009,.022]],
          null,shovel,plain,{sides:8});
      }
      mesh.panel(0,[[.838,.224,.017,.046],[.869,.224,.015,.05]],
        null,"#c4cfd0",plain,{boxiness:.23,wrinkles:0});
    },
    headwear(mesh) {
      mesh.panel(0,[[.094,.132,.135],[.164,.144,.146,-.007],[.224,.128,.131,-.012],
        [.246,.093,.092,-.014]],null,coat,cloth,{boxiness:.69});
      mesh.panel(0,[[.075,.111,.042,.093],[.112,.132,.05,.093],[.173,.124,.046,.09],
        [.184,.099,.034,.084]],null,fur,fleece,{boxiness:.52});
      for (const ear of [-1,1]) mesh.panel(ear*.118,[[variant===1 ? .024 : -.05,.029,.045,-.011],
        [.044,.041,.067,-.01],[.136,.032,.081,-.02]],null,fur,fleece,{boxiness:.68});
    },
    sleeve(mesh) {
      mesh.panel(0,[[-.193,.076,.079],[-.158,.079,.081]],null,"#cad3c2",plain);
    },
  };
}

export const winterCoat: Uniform = {
  sleeveColor: "#476780", trousers: "#48505a",
  jacket(mesh) {
    jacket(mesh,"#476780",-.18,true);
    // Overlapping padded sections widen the silhouette toward the shoulders.
    for (const [y,width] of [[-.16,.216],[0,.209],[.16,.217],[.31,.238]]) {
      mesh.panel(0,[[y,width-.015,.145,-.014],[y+.034,width,.17,-.014],
        [y+.101,width+.006,.173,-.014],[y+.148,width-.009,.151,-.014]],null,"#476780",cloth);
    }
    mesh.panel(0,[[.419,.195,.13,-.044],[.458,.202,.149,-.048],[.525,.153,.127,-.05],
      [.554,.116,.099,-.044]],null,"#cbc0a6",fleece);
  },
  headwear() {},
  sleeve(mesh) {
    mesh.panel(0,[[-.292,.073,.075],[-.244,.086,.088],[-.165,.081,.082],
      [-.095,.099,.098],[-.028,.105,.106],[.035,.086,.091]],null,"#476780",cloth);
  },
  forearm(mesh) {
    mesh.panel(0,[[-.35,.042,.046,.033],[-.315,.059,.054,.025],[-.247,.05,.052,.013]],
      null,"#343c42",cloth);
    mesh.panel(0,[[-.259,.052,.055,.012],[-.228,.069,.069,.008],[-.148,.075,.078],
      [-.11,.07,.07],[-.047,.082,.084],[.025,.074,.076]],null,"#476780",cloth);
  },
};

export function builder(variant: number): Uniform {
  const vest = ["#f37b32","#e99a34","#ed6937"][variant];
  const denim = ["#41566b","#465968","#525e66"][variant], tape = "#e8ecd1";
  return {
    sleeveColor: denim, trousers: denim,
    jacket(mesh) {
      jacket(mesh,vest,-.18,true);
      for (const y of [-.105,.015]) mesh.panel(0,[[y,.222,.156,-.012],
        [y+.046,.224,.16,-.013]],null,tape,plain);
      // Continue the shoulder reflectors over the back for approaching and retreating views.
      for (const side of [-1,1]) for (const face of [-1,1]) {
        mesh.panel(0,[[.045,.027,.023,face*.122-.01,side*.104],[.30,.034,.025,face*.153-.012,side*.114],
          [.416,.037,.031,face*.142-.024,side*.13],[.476,.03,.08,face*.057-.021,side*.124]],
          null,tape,plain);
      }
      mesh.panel(.17,[[-.211,.045,.054,-.02],[-.16,.072,.075,-.02],[-.031,.076,.073,-.02]],
        null,"#755237",cloth,{boxiness:.48});
    },
    headwear(mesh) {
      mesh.panel(0,[[.087,.167,.178,.018],[.11,.173,.184,.023],[.133,.147,.152],
        [.204,.135,.143,-.008],[.256,.098,.111,-.009],[.272,.054,.072,-.009]],
        null,"#ffd345",plain,{sides:26});
      mesh.panel(0,[[.224,.035,.126],[.264,.036,.105],[.295,.025,.071]],null,"#ffdf69",plain);
      if (variant===1) mesh.panel(0,[[.123,.042,.022,.151],[.177,.043,.023,.147]],
        null,"#e8e4cb",plain,{boxiness:.4});
      if (variant===2) for (const side of [-1,1]) mesh.panel(side*.135,
        [[-.024,.029,.043],[.004,.045,.063],[.075,.042,.057],[.115,.024,.044]],null,denim,plain);
    },
    sleeve(mesh) {
      mesh.panel(0,[[-.106,.084,.086],[-.031,.09,.091],[.028,.072,.075]],null,denim,cloth);
    },
  };
}

const police: Uniform = {
  sleeveColor: navy, trousers:"#344158",
  jacket(mesh) {
    jacket(mesh,navy,-.28);
    // Opposite breast pockets and the central fastening also read in profile.
    for (const x of [-.088,.088]) mesh.panel(x,[[.237,.043,.012,.123],[.253,.050,.016,.128],
      [.286,.05,.013,.126]],null,"#485e75",cloth,{boxiness:.34});
    mesh.panel(-.086,[[.308,.004,.009,.126],[.33,.034,.014,.13],[.361,.031,.011,.13]],
      null,brass,plain,{sides:6,boxiness:.65});
    mesh.panel(0,[[.005,.183,.141],[.059,.181,.14]],null,"#283033",plain);
    mesh.panel(0,[[.012,.03,.008,.142],[.054,.031,.008,.142]],null,brass,plain,{boxiness:.25});
    mesh.panel(.155,[[-.073,.046,.039,.043],[-.04,.054,.044,.045],[.058,.047,.044,.045]],
      null,"#34383b",cloth,{boxiness:.38});
    mesh.panel(-.096,[[.29,.032,.012,.135],[.375,.034,.018,.119]],null,"#283137",plain,{boxiness:.3});
    mesh.panel(-.111,[[.358,.006,.007,.12],[.451,.006,.006,.105]],null,"#283137",plain);
    for (const side of [-1,1]) mesh.panel(side*.147,[[.421,.057,.063,-.016],[.448,.064,.064,-.016],
      [.465,.038,.049,-.015]],null,"#647590",cloth,{boxiness:.55});
  },
  headwear(mesh) {
    // The peaked cap has a broad flat crown and a separate forward-projecting visor.
    mesh.panel(0,[[.084,.109,.115],[.109,.127,.13],[.158,.127,.129]],null,"#252d38",cloth);
    mesh.panel(0,[[.143,.127,.132],[.176,.154,.156,.014],[.204,.172,.165,.021],
      [.222,.17,.158,.024],[.232,.119,.122,.024]],null,navy,cloth,{wrinkles:.016});
    mesh.panel(0,[[.096,.092,.084,.093],[.105,.121,.087,.092],[.12,.12,.081,.079]],
      null,"#242b32",plain,{sides:24});
    for (let i=0;i<8;i++) {
      mesh.panel(0,[[.122,.13,.134],[.148,.132,.137]],null,"#c6cfd1",plain,
        {start:i*Math.PI/4,span:Math.PI/8,sides:4,wrinkles:0});
    }
    mesh.panel(0,[[.128,.01,.007,.13],[.151,.027,.009,.139],[.176,.019,.008,.145]],null,brass,plain,{sides:8});
  },
  sleeve(mesh) {
    mesh.panel(0,[[-.123,.077,.081,-.005],[-.102,.08,.08,-.005]],null,"#8097a9",cloth);
  },
};

const firefighter: Uniform = {
  sleeveColor: charcoal, trousers:"#414846",
  jacket(mesh) {
    jacket(mesh,charcoal,-.21,true);
    for (const [y,w,d] of [[-.16,.226,.173],[.24,.213,.174]]) {
      mesh.panel(0,[[y,w,d,-.01],[y+.044,w+.004,d+.003,-.01]],null,lime,plain);
      mesh.panel(0,[[y+.015,w+.006,d+.004,-.01],[y+.028,w+.006,d+.004,-.01]],null,"#d4d8c6",plain);
    }
    // Air cylinder with two retaining straps, visible from the back and both sides.
    mesh.panel(0,[[-.115,.033,.036,-.207],[-.079,.089,.092,-.209],[.297,.095,.098,-.21],
      [.36,.080,.08,-.21],[.395,.031,.039,-.21]],null,"#bcc3aa",plain,{sides:18});
    for (const y of [.015,.232]) mesh.panel(0,[[y,.097,.102,-.21],[y+.032,.096,.102,-.21]],null,"#40473e",cloth);
    for (const side of [-1,1]) mesh.panel(0,[[.018,.027,.014,.131,side*.12],
      [.22,.032,.016,.145,side*.106],[.407,.032,.026,.117,side*.124],[.462,.026,.057,.044,side*.137]],
      null,"#665a48",cloth,{boxiness:.48});
  },
  headwear(mesh) {
    mesh.panel(0,[[-.122,.141,.129,-.042],[.021,.151,.146,-.04],[.13,.14,.132,-.037]],
      null,"#ab9b68",cloth,{start:1,span:4.28,sides:24,frayedHem:.027});
    mesh.panel(0,[[.089,.181,.19,-.032],[.114,.186,.205,-.039],[.137,.151,.151,-.012],
      [.199,.14,.142,-.006],[.255,.101,.102],[.279,.044,.055]],null,"#b34231",plain,{sides:26});
    mesh.panel(0,[[.24,.032,.123],[.269,.032,.102],[.298,.017,.065]],null,"#d46642",plain,{sides:16});
    mesh.panel(0,[[.13,.021,.014,.149],[.168,.041,.016,.142],[.211,.035,.012,.125]],
      null,brass,plain,{boxiness:.55});
  },
  sleeve(mesh) {
    mesh.panel(0,[[-.218,.069,.077],[-.176,.077,.078]],null,lime,plain);
  },
};

const chef: Uniform = {
  sleeveColor: linen, trousers:"#4b5051",
  jacket(mesh) {
    jacket(mesh,linen,-.168);
    mesh.panel(0,[[.43,.148,.118],[.454,.139,.118],[.486,.111,.094],[.507,.083,.073]],
      null,"#a44034",cloth);
    mesh.panel(.034,[[.267,.028,.012,.143],[.342,.035,.014,.139],[.453,.029,.017,.103]],
      null,"#b64937",cloth,{boxiness:.6});
    for (const side of [-1,1]) for (const y of [.04,.126,.212,.30]) {
      mesh.panel(side*.067,[[y,.01,.009,.122],[y+.012,.014,.012,.129],[y+.022,.011,.01,.126]],
        null,"#3d4241",plain,{sides:8});
    }
    mesh.panel(0,[[-.37,.128,.029,.127],[-.32,.145,.034,.131],[-.022,.146,.039,.119],
      [.046,.135,.036,.114]],null,"#d0c5ae",cloth,{boxiness:.45,frayedHem:.032});
  },
  headwear(mesh) {
    mesh.panel(0,[[.10,.118,.12],[.133,.128,.13],[.24,.137,.134,-.008]],
      null,linen,cloth,{wrinkles:.018});
    mesh.panel(0,[[.21,.131,.126],[.235,.16,.154,-.012],[.306,.179,.17,-.021],
      [.349,.16,.156,-.02],[.369,.115,.111,-.02]],null,"#f3edda",cloth,{wrinkles:.095});
    for (let i=0;i<9;i++) {
      const a=i*Math.PI*2/9;
      mesh.panel(Math.sin(a)*.143,[[.237,.012,.015,Math.cos(a)*.143-.016],[.304,.026,.025,Math.cos(a)*.149-.02],
        [.346,.017,.017,Math.cos(a)*.142-.02]],null,"#e6deca",cloth,{sides:8});
    }
  },
  sleeve(mesh) {
    mesh.panel(0,[[-.29,.065,.063,.003],[-.241,.074,.073,.003]],null,"#d6ceba",cloth);
  },
};

const porcelain = "#f4f1e4", scrub = "#498f93", tubing = "#293b45";
const doctor: Uniform = {
  sleeveColor: porcelain, trousers: scrub,
  jacket(mesh) {
    mesh.panel(0,[[-.128,.168,.113],[.09,.153,.12],[.294,.169,.133],
      [.408,.181,.113,-.012],[.458,.13,.087],[.487,.073,.062,.015]],null,scrub,cloth);
    mesh.panel(0,[[.472,.064,.06,.025],[.509,.071,.061,.041],[.555,.066,.059,.055]],
      null,"#928979",plain);
    // Leave the coat open down the front so the scrubs show between the tails.
    mesh.panel(0,[[-.48,.239,.159,-.018],[-.39,.233,.158,-.013],[-.12,.207,.15,-.012],
      [.07,.186,.143],[.28,.197,.15],[.41,.227,.153,-.014],[.47,.195,.129,-.018],[.50,.094,.084]],
      null,porcelain,plain,{start:.29,span:2*Math.PI-.58,sides:32,frayedHem:.046});
    for (const side of [-1,1]) {
      mesh.panel(0,[[.18,.012,.008,.157,side*.046],[.32,.031,.011,.158,side*.055],
        [.38,.047,.013,.142,side*.081],[.405,.027,.014,.134,side*.078],
        [.47,.034,.023,.095,side*.071],[.49,.018,.025,.061,side*.064]],null,"#fffcf0",plain);
      mesh.panel(side*.117,[[-.085,.054,.009,.113],[-.064,.061,.013,.117],[.055,.058,.013,.112]],
        null,"#dad9cc",cloth,{boxiness:.48});
    }
    // A hanging stethoscope and a clipped ID sit proud of the lapels.
    mesh.panel(0,[[.19,.01,.009,.165,-.08],[.23,.009,.009,.163,-.098],[.36,.009,.009,.151,-.11],
      [.435,.009,.009,.118,-.104],[.492,.009,.01,.063,-.075]],null,tubing,plain,{sides:8});
    mesh.panel(0,[[.188,.009,.009,.166,-.08],[.196,.01,.009,.169,-.056],[.24,.009,.009,.17,-.045],
      [.30,.009,.009,.164,-.055]],null,tubing,plain,{sides:8});
    mesh.panel(-.055,[[.282,.016,.009,.165],[.299,.022,.012,.167],[.318,.015,.009,.16]],null,"#acb8b8",plain);
    mesh.panel(.104,[[.212,.031,.008,.132],[.27,.031,.009,.129]],null,"#508497",plain,{boxiness:.28});
  },
  headwear(mesh) {
    mesh.panel(0,[[.083,.116,.12],[.107,.127,.131],[.162,.13,.135,-.005],
      [.207,.111,.115,-.011],[.228,.065,.078,-.015]],null,scrub,cloth,{wrinkles:.058});
    mesh.panel(0,[[-.083,.068,.042,.078],[-.061,.091,.053,.079],[-.014,.096,.049,.079],
      [.002,.076,.031,.088]],null,"#a4d3cb",cloth,{boxiness:.75});
  },
  sleeve(mesh) {
    mesh.panel(0,[[-.294,.066,.064],[-.251,.071,.071]],null,"#d1dcd6",cloth);
  },
};

const sweater = "#a12f44", ice = "#efe9ce", ink = "#263c51";
const hockeyPlayer: Uniform = {
  hockeyStick: true,
  sleeveColor: sweater, trousers: ink,
  jacket(mesh) {
    jacket(mesh,sweater,-.24,true);
    mesh.panel(0,[[.319,.232,.185,-.016],[.366,.257,.185,-.022],[.424,.268,.183,-.021],
      [.459,.255,.164,-.022],[.482,.195,.142,-.013],[.505,.110,.108]],null,ink,cloth);
    mesh.panel(0,[[-.227,.222,.154,-.014],[-.157,.224,.16,-.015]],null,ice,cloth);
    mesh.panel(0,[[-.151,.224,.162,-.015],[-.119,.222,.16,-.015]],null,ink,cloth);
    for (const face of [-1,1]) {
      // The seven sits on both faces of the jersey, including the curved back.
      mesh.panel(0,[[.004,.024,.009,.162*face-.014,.044*face],
        [.164,.024,.010,.168*face-.014,-.045*face],[.206,.024,.01,.17*face-.014,-.058*face]],
        null,ice,plain,{boxiness:.25});
      mesh.panel(0,[[.181,.083,.01,.17*face-.014],[.219,.083,.01,.17*face-.014]],
        null,ice,plain,{boxiness:.20});
    }
  },
  headwear(mesh) {
    mesh.panel(0,[[.075,.141,.15],[.13,.149,.153,-.006],[.19,.14,.146,-.008],
      [.236,.114,.117,-.01],[.251,.071,.084,-.014]],null,ink,plain,{sides:26});
    for (const side of [-1,1]) {
      mesh.panel(side*.124,[[-.037,.018,.057],[.012,.03,.067],[.099,.028,.082]],
        null,ink,plain,{wrinkles:0});
      mesh.panel(side*.067,[[.202,.013,.095,-.005],[.224,.013,.078,-.011],[.241,.009,.034,-.012]],null,"#52697b",plain);
    }
    // Open cage over the face. The bars arc out over the nose and taper under the chin.
    for (const [y,w,d] of [[-.101,.112,.129],[-.045,.139,.166],[.023,.148,.174],[.086,.146,.165]]) {
      mesh.panel(0,[[y,w,d,.012],[y+.011,w,d,.012]],null,"#bac8c9",plain,
        {start:-1.38,span:2.76,sides:18,wrinkles:0});
    }
    for (const x of [-.085,-.028,.028,.085]) {
      const curve = Math.sqrt(1-(x/.15)**2);
      mesh.panel(x,[[-.099,.005,.006,.012+.129*curve],[-.045,.005,.006,.012+.166*curve],
        [.023,.005,.006,.012+.174*curve],[.089,.005,.006,.012+.165*curve]],null,"#b2c1c3",plain,{sides:8});
    }
  },
  sleeve(mesh) {
    mesh.panel(0,[[-.244,.065,.072],[-.192,.076,.078]],null,ice,cloth);
    mesh.panel(0,[[-.179,.075,.079],[-.152,.08,.08]],null,ink,cloth);
    mesh.panel(0,[[-.063,.09,.093],[.001,.103,.109],[.045,.073,.08]],null,ink,cloth);
  },
  forearm(mesh) {
    mesh.panel(0,[[-.243,.054,.058,.008],[-.202,.058,.061],[-.08,.067,.067],[.018,.051,.056]],
      null,sweater,cloth);
    mesh.panel(0,[[-.365,.044,.047,.039],[-.342,.067,.063,.029],[-.274,.077,.068,.022],
      [-.237,.069,.061,.012],[-.198,.076,.073,.007],[-.164,.075,.069,.003]],
      null,ink,cloth,{boxiness:.64});
    for (const y of [-.296,-.265,-.194]) mesh.panel(0,[[y,.071,.067,.018],[y+.013,.074,.069,.019]],
      null,"#c0c6b8",cloth);
  },
  shin(mesh) {
    mesh.panel(0,[[-.266,.071,.075,-.01],[-.184,.079,.087],[.012,.084,.093,.01]],
      null,ice,cloth);
    for (const y of [-.219,-.157]) mesh.panel(0,[[y,.079,.087],[y+.032,.081,.09]],null,sweater,cloth);
  },
};

const soldier: Uniform = {
  sleeveColor: "#676f51", trousers: "#545f48",
  jacket(mesh) {
    jacket(mesh,"#727951",-.18);
    // Stagger the fabric patches around the body so the pattern wraps onto the back.
    for (let i=0;i<8;i++) {
      const y = -.12 + .085*(i%3);
      mesh.panel(0,[[y,.202,.143,-.01],[y+.044,.205,.146,-.012],[y+.087,.199,.143,-.01]],
        null,i%2 ? "#50573e" : "#96906b",cloth,{start:i*.79,span:.50,sides:5,frayedHem:.017});
    }
    mesh.panel(0,[[.048,.186,.149],[.12,.19,.15],[.325,.206,.158,-.013],[.398,.211,.152,-.019]],
      null,"#4f5b43",cloth,{boxiness:.82});
    for (const x of [-.109,0,.109]) {
      const z = x === 0 ? .157 : .135;
      mesh.panel(x,[[.078,.044,.024,z],[.097,.052,.033,z],[.206,.052,.033,z],[.22,.047,.03,z]],
        null,"#768064",cloth,{boxiness:.42});
      mesh.panel(x,[[.184,.054,.037,z],[.215,.056,.037,z]],
        null,"#656e50",cloth,{boxiness:.46});
    }
    for (const side of [-1,1]) mesh.panel(0,[[.26,.025,.02,.14,side*.116],
      [.403,.032,.031,.119,side*.129],[.465,.028,.074,.026,side*.135]],
      null,"#71795b",cloth);
    mesh.panel(0,[[.02,.105,.05,-.16],[.056,.139,.065,-.17],[.31,.14,.074,-.174],
      [.363,.103,.057,-.161]],null,"#5b654d",cloth,{boxiness:.65});
  },
  headwear(mesh) {
    mesh.panel(0,[[.056,.152,.151,-.014],[.074,.159,.158,-.012],[.107,.145,.151],
      [.177,.139,.142,-.006],[.215,.113,.121,-.011],[.238,.073,.078,-.01],[.246,.029,.033,-.011]],
      null,"#768157",cloth,{sides:24,wrinkles:.018});
    mesh.panel(0,[[.077,.153,.156,-.006],[.102,.15,.154,-.005]],null,"#4b543d",cloth);
    for (const side of [-1,1]) mesh.panel(0,[[-.084,.011,.018,.046,side*.056],
      [-.043,.012,.02,.039,side*.09],[.064,.014,.025,-.002,side*.126]],
      null,"#686b53",cloth);
  },
  sleeve(mesh) {
    for (let i=0;i<3;i++) mesh.panel(0,[[-.18+i*.033,.078,.079,-.004],[-.114+i*.033,.081,.081,-.004]],
      null,i%2 ? "#9a9070" : "#4d593f",cloth,{start:i*2.15,span:1.55,sides:7,frayedHem:.018});
  },
};

function puff(mesh: Outfit, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string) {
  mesh.panel(x, [[y-ry,rx*.08,rz*.08,z],[y-ry*.68,rx*.75,rz*.75,z],[y,rx,rz,z],
    [y+ry*.68,rx*.75,rz*.75,z],[y+ry,rx*.08,rz*.08,z]], null,color,fleece,{sides:14});
}

const cherry = "#ef3d4c", custard = "#ffcf49", plum = "#683779", turquoise = "#26bcb4";
const clown: Uniform = {
  sleeveColor: turquoise, trousers: plum,
  jacket(mesh) {
    jacket(mesh,custard,-.24,true);
    for (const [y,z,color] of [[-.09,.144,turquoise],[.09,.149,cherry],[.27,.152,plum]] as const) {
      puff(mesh,0,y,z,.045,.045,.04,color);
    }
    for (let i=0;i<10;i++) {
      const angle = i*Math.PI/5;
      puff(mesh,Math.sin(angle)*.141,.46,Math.cos(angle)*.105,.075,.043,.062,linen);
    }
  },
  headwear(mesh) {
    // The wig wraps around the back, leaving the zombie face visible from the front.
    for (let i=0;i<7;i++) {
      const angle = 1.05+i*.70;
      puff(mesh,Math.sin(angle)*.142,.126+.025*Math.cos(i*2),Math.cos(angle)*.102,
        .102,.099,.098,i%2 ? "#f16928" : cherry);
    }
    mesh.panel(-.025,[[.169,.107,.099,-.016],[.196,.107,.099,-.016],[.323,.023,.023,-.026,-.036]],
      null,turquoise,cloth);
    puff(mesh,-.063,.328,-.026,.034,.033,.034,custard);
    puff(mesh,0,.026,.153,.045,.041,.046,cherry);
  },
  sleeve(mesh) {
    for (const y of [-.222,-.112]) mesh.panel(0,[[y,.076,.08],[y+.044,.083,.086]],null,linen,cloth);
  },
  boot(mesh) {
    mesh.panel(0,[[-.082,.084,.162,.062],[-.069,.093,.173,.068],[-.051,.095,.173,.068]],
      null,plum,plain,{boxiness:.72});
    mesh.panel(0,[[-.053,.091,.169,.069],[-.023,.093,.168,.072],[.008,.086,.147,.079],
      [.026,.069,.089,.129],[.036,.047,.056,.153]],null,cherry,plain);
    mesh.panel(0,[[-.025,.071,.085,.003],[.066,.061,.061,-.012],[.107,.063,.06,-.014]],null,cherry,cloth);
  },
};

const polarFur = "#e7e8da", cream = "#fff7dc", cocoa = "#4a3339";
const bearMascot: Uniform = {
  sleeveColor: polarFur, trousers: polarFur,
  jacket(mesh) {
    puff(mesh,0,.146,-.012,.253,.393,.186,polarFur);
    puff(mesh,0,.13,.125,.164,.245,.068,cream);
    puff(mesh,0,-.076,-.182,.082,.084,.084,polarFur);
    mesh.panel(0,[[.345,.214,.164],[.398,.209,.162],[.445,.171,.132]],null,"#247ab7",fleece);
    mesh.panel(-.107,[[.058,.044,.017,.19],[.24,.046,.017,.183],[.393,.045,.02,.15]],
      null,"#247ab7",fleece,{boxiness:.4,frayedHem:.022});
  },
  headwear(mesh) {
    puff(mesh,0,.094,-.003,.231,.222,.197,polarFur);
    for (const side of [-1,1]) {
      const y = side<0 ? .244 : .283;
      puff(mesh,side*.18,y,-.021,.096,.088,.064,polarFur);
      puff(mesh,side*.184,y,.026,.058,.053,.023,cocoa);
      puff(mesh,side*.080,.146,.171,.03,.037,.018,cocoa);
      puff(mesh,side*.045,.025,.166,.074,.063,.066,cream);
    }
    // A split ear exposes the wadding and makes the costume legible from above.
    puff(mesh,-.229,.295,-.008,.037,.036,.035,linen);
    puff(mesh,-.245,.309,.002,.023,.024,.021,cream);
    puff(mesh,0,.065,.222,.046,.032,.029,cocoa);
  },
  sleeve(mesh) {
    puff(mesh,0,-.112,-.004,.095,.162,.091,polarFur);
  },
  forearm(mesh) {
    puff(mesh,0,-.129,0,.073,.154,.075,polarFur);
    puff(mesh,0,-.286,.021,.088,.103,.08,polarFur);
    puff(mesh,0,-.293,.085,.046,.049,.023,cream);
  },
};

const swat: Uniform = {
  sleeveColor: "#34424e", trousers: "#293540",
  jacket(mesh) {
    jacket(mesh,"#354450",-.16);
    mesh.panel(0,[[.01,.185,.15],[.07,.202,.169],[.32,.22,.172],[.407,.204,.155]],
      null,"#222c35",cloth,{boxiness:.62});
    for (const y of [.09,.17,.25]) mesh.panel(0,[[y,.19,.175],[y+.044,.205,.181]],
      null,"#445462",plain,{boxiness:.55});
    mesh.panel(0,[[.326,.083,.012,.17],[.36,.083,.012,.17]],null,"#bac4bd",cloth,{boxiness:.34});
  },
  headwear(mesh) {
    mesh.panel(0,[[.014,.147,.147],[.07,.16,.162],[.169,.151,.152],[.221,.11,.115],[.243,.056,.067]],
      null,"#273440",plain,{sides:22});
    mesh.panel(0,[[-.055,.128,.16,.026],[.036,.153,.177,.024],[.13,.149,.174,.015]],
      null,"#7193a0",plain,{start:-1.23,span:2.46,sides:14});
    mesh.panel(0,[[.111,.153,.184,.01],[.139,.155,.181,.009]],null,"#182833",plain);
  },
  sleeve(mesh) { puff(mesh,0,-.045,0,.101,.10,.102,"#465765"); },
  forearm(mesh) {
    mesh.panel(0,[[-.36,.043,.05,.034],[-.30,.063,.065,.028],[-.23,.061,.063,.012],
      [-.12,.071,.074,.005],[-.027,.058,.062]],null,"#303d48",cloth);
    puff(mesh,0,-.145,.052,.061,.092,.032,"#4f5c64");
  },
  shin(mesh) { puff(mesh,0,-.055,.066,.081,.099,.037,"#42525e"); },
};

const welder: Uniform = {
  sleeveColor: "#bc7043", trousers: "#505852",
  jacket(mesh) {
    jacket(mesh,"#b46d43",-.18);
    mesh.panel(0,[[-.27,.183,.043,.115],[-.11,.195,.04,.123],[.13,.173,.038,.129],
      [.32,.128,.027,.141],[.399,.103,.025,.134]],null,"#794930",cloth,{boxiness:.53,frayedHem:.012});
    for (const side of [-1,1]) mesh.panel(side*.092,[[.32,.021,.022,.15],[.438,.023,.032,.105],[.472,.023,.068,.017]],
      null,"#533a31",cloth);
  },
  headwear(mesh) {
    mesh.panel(0,[[.093,.131,.132],[.16,.135,.14],[.217,.1,.104],[.232,.057,.061]],null,"#c2804c",cloth);
    mesh.panel(0,[[-.12,.071,.025,.118],[-.061,.122,.046,.131],[.118,.143,.05,.12],[.196,.128,.044,.096]],
      null,"#353c38",plain,{boxiness:.36});
    mesh.panel(0,[[.044,.098,.014,.17],[.14,.103,.014,.167]],null,"#a39572",plain,{boxiness:.3});
    mesh.panel(0,[[.06,.08,.012,.187],[.122,.081,.012,.184]],null,"#275452",plain,{boxiness:.3});
    for (const side of [-1,1]) puff(mesh,side*.138,.108,.042,.022,.024,.024,brass);
  },
  sleeve(mesh) { mesh.panel(0,[[-.25,.072,.077],[-.19,.079,.084]],null,"#82563a",cloth); },
  forearm(mesh) {
    mesh.panel(0,[[-.359,.044,.053,.039],[-.313,.063,.071,.026],[-.22,.065,.07,.009],[-.124,.077,.081]],
      null,"#dbad62",cloth,{boxiness:.68});
  },
};

function racingSuit(cyclist: boolean, skater = false): Uniform {
  const color = skater ? "#9c426c" : cyclist ? "#d78b2e" : "#268f9d";
  return {
    sleeveColor: color, trousers: "#293d50",
    jacket(mesh) {
      jacket(mesh, color, -.14);
      mesh.panel(0,[[.20,.178,.139],[.245,.19,.146,-.006]],null,linen,cloth);
    },
    sleeve(mesh) {
      mesh.panel(0,[[-.19,.073,.076],[-.145,.077,.08]],null,linen,cloth);
    },
    headwear(mesh) {
      if (cyclist) {
        mesh.panel(0,[[.09,.12,.143,-.005],[.15,.135,.168,-.015],[.204,.122,.152,-.024],
          [.25,.071,.104,-.03],[.26,.025,.050,-.03]],null,"#f0c64c",plain);
        for (const x of [-.055,.055]) mesh.panel(x,[[.21,.016,.088,-.03],[.246,.013,.072,-.021]],
          null,charcoal,plain);
      } else {
        mesh.panel(0,[[.102,.122,.121],[.16,.124,.119],[.205,.108,.107],
          [.245,.048,.053],[.256,.012,.014]],null,"#d34148",fleece);
        mesh.panel(0,[[.066,.118,.123,.009],[.117,.125,.133,.008]],null,charcoal,plain);
        mesh.panel(0,[[.072,.083,.045,.099],[.113,.098,.048,.095]],null,"#72bad4",plain);
      }
    },
  };
}

export const uniforms = { skater: racingSuit(false,true), skier: racingSuit(false), cyclist: racingSuit(true), clown, bearMascot, welder, swat, chef, soldier, police, doctor, firefighter, hockeyPlayer };
export type { Uniform };

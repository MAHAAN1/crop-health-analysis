// District → coordinate mapping. bbox: [minLon, minLat, maxLon, maxLat]
export type District = {
  name: string;
  lat: number;
  lon: number;
  bbox: [number, number, number, number];
};

export type Region = {
  name: string;
  districts: District[];
};

export type StateData = {
  name: string;
  regions: Region[];
};

// Helper to build a ~0.4° bbox around a center point
const b = (lat: number, lon: number, d = 0.2): [number, number, number, number] => [
  +(lon - d).toFixed(4),
  +(lat - d).toFixed(4),
  +(lon + d).toFixed(4),
  +(lat + d).toFixed(4),
];

const mk = (name: string, lat: number, lon: number): District => ({
  name,
  lat,
  lon,
  bbox: b(lat, lon),
});

export const STATES: StateData[] = [
  {
    name: "Andhra Pradesh",
    regions: [
      {
        name: "North Coastal",
        districts: [
          mk("Srikakulam", 18.2949, 83.8938),
          mk("Vizianagaram", 18.1167, 83.4167),
          mk("Visakhapatnam", 17.6868, 83.2185),
          mk("Alluri Sitharama Raju", 18.0, 82.5),
          mk("Anakapalli", 17.6911, 83.0044),
        ],
      },
      {
        name: "Godavari Region",
        districts: [
          mk("Kakinada", 16.9891, 82.2475),
          mk("East Godavari", 17.3213, 82.0407),
          mk("Dr. B.R. Ambedkar Konaseema", 16.5449, 81.9959),
          mk("Eluru", 16.7107, 81.0953),
          mk("West Godavari", 16.9174, 81.3399),
        ],
      },
      {
        name: "Krishna–Guntur",
        districts: [
          mk("Krishna", 16.1758, 81.1389),
          mk("NTR District", 16.5062, 80.6480),
          mk("Guntur", 16.3067, 80.4365),
          mk("Bapatla", 15.9044, 80.4675),
          mk("Palnadu", 16.3500, 79.9000),
        ],
      },
      {
        name: "Prakasam–Nellore",
        districts: [
          mk("Prakasam", 15.5057, 79.5873),
          mk("SPSR Nellore", 14.4426, 79.9865),
        ],
      },
      {
        name: "Rayalaseema",
        districts: [
          mk("Kurnool", 15.8281, 78.0373),
          mk("Nandyal", 15.4781, 78.4836),
          mk("Anantapuramu", 14.6819, 77.6006),
          mk("Sri Sathya Sai", 14.1667, 77.8000),
          mk("YSR Kadapa", 14.4673, 78.8242),
          mk("Annamayya", 13.9500, 78.7500),
          mk("Tirupati", 13.6288, 79.4192),
          mk("Chittoor", 13.2172, 79.1003),
        ],
      },
    ],
  },
  {
    name: "Telangana",
    regions: [
      {
        name: "North Telangana",
        districts: [
          mk("Adilabad", 19.6644, 78.5320),
          mk("Kumuram Bheem Asifabad", 19.3667, 79.2833),
          mk("Mancherial", 18.8714, 79.4444),
          mk("Nirmal", 19.0967, 78.3450),
          mk("Nizamabad", 18.6725, 78.0941),
          mk("Kamareddy", 18.3200, 78.3400),
        ],
      },
      {
        name: "Central Telangana",
        districts: [
          mk("Karimnagar", 18.4386, 79.1288),
          mk("Rajanna Sircilla", 18.3833, 78.8167),
          mk("Peddapalli", 18.6167, 79.3667),
          mk("Jagitial", 18.7944, 78.9120),
          mk("Siddipet", 18.1018, 78.8521),
        ],
      },
      {
        name: "Hyderabad Region",
        districts: [
          mk("Hyderabad", 17.3850, 78.4867),
          mk("Medchal–Malkajgiri", 17.6300, 78.4830),
          mk("Rangareddy", 17.2403, 78.4294),
          mk("Vikarabad", 17.3372, 77.9047),
        ],
      },
      {
        name: "Warangal Region",
        districts: [
          mk("Hanamkonda (Urban)", 18.0167, 79.5667),
          mk("Warangal Rural", 17.9784, 79.5941),
          mk("Jangaon", 17.7244, 79.1561),
          mk("Mahabubabad", 17.5950, 80.0033),
          mk("Jayashankar Bhupalpally", 18.4167, 79.9500),
        ],
      },
      {
        name: "Khammam Region",
        districts: [
          mk("Khammam", 17.2473, 80.1514),
          mk("Bhadradri Kothagudem", 17.5500, 80.6167),
        ],
      },
      {
        name: "South Telangana",
        districts: [
          mk("Mahabubnagar", 16.7393, 77.9974),
          mk("Narayanpet", 16.7460, 77.4940),
          mk("Wanaparthy", 16.3625, 78.0625),
          mk("Jogulamba Gadwal", 16.2350, 77.7950),
          mk("Nagarkurnool", 16.4833, 78.3167),
        ],
      },
      {
        name: "Nalgonda Region",
        districts: [
          mk("Nalgonda", 17.0575, 79.2671),
          mk("Suryapet", 17.1400, 79.6200),
          mk("Yadadri Bhuvanagiri", 17.5300, 78.9600),
        ],
      },
    ],
  },
];

export const districts = STATES.flatMap(state => state.regions.flatMap(region => region.districts));

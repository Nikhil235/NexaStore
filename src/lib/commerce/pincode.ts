import { checkPincodeServiceability, type PincodeServiceability, type StorePricingConfig } from './pricing'

export interface IndianPincodeLocation {
  pincode: string
  city: string
  state: string
  zone: 'metro' | 'regional' | 'remote'
}

const THREE_DIGIT_CITIES: Record<string, { city: string; state: string; zone?: 'metro' | 'regional' | 'remote' }> = {
  '110': { city: 'New Delhi', state: 'Delhi', zone: 'metro' },
  '121': { city: 'Faridabad', state: 'Haryana', zone: 'metro' },
  '122': { city: 'Gurugram', state: 'Haryana', zone: 'metro' },
  '141': { city: 'Ludhiana', state: 'Punjab', zone: 'regional' },
  '143': { city: 'Amritsar', state: 'Punjab', zone: 'regional' },
  '160': { city: 'Chandigarh', state: 'Chandigarh', zone: 'regional' },
  '201': { city: 'Noida', state: 'Uttar Pradesh', zone: 'metro' },
  '226': { city: 'Lucknow', state: 'Uttar Pradesh', zone: 'regional' },
  '248': { city: 'Dehradun', state: 'Uttarakhand', zone: 'regional' },
  '302': { city: 'Jaipur', state: 'Rajasthan', zone: 'regional' },
  '313': { city: 'Udaipur', state: 'Rajasthan', zone: 'regional' },
  '342': { city: 'Jodhpur', state: 'Rajasthan', zone: 'regional' },
  '380': { city: 'Ahmedabad', state: 'Gujarat', zone: 'metro' },
  '390': { city: 'Vadodara', state: 'Gujarat', zone: 'regional' },
  '395': { city: 'Surat', state: 'Gujarat', zone: 'regional' },
  '400': { city: 'Mumbai', state: 'Maharashtra', zone: 'metro' },
  '403': { city: 'Panaji', state: 'Goa', zone: 'regional' },
  '410': { city: 'Navi Mumbai', state: 'Maharashtra', zone: 'metro' },
  '411': { city: 'Pune', state: 'Maharashtra', zone: 'metro' },
  '440': { city: 'Nagpur', state: 'Maharashtra', zone: 'regional' },
  '452': { city: 'Indore', state: 'Madhya Pradesh', zone: 'regional' },
  '462': { city: 'Bhopal', state: 'Madhya Pradesh', zone: 'regional' },
  '492': { city: 'Raipur', state: 'Chhattisgarh', zone: 'regional' },
  '500': { city: 'Hyderabad', state: 'Telangana', zone: 'metro' },
  '520': { city: 'Vijayawada', state: 'Andhra Pradesh', zone: 'regional' },
  '530': { city: 'Visakhapatnam', state: 'Andhra Pradesh', zone: 'regional' },
  '560': { city: 'Bengaluru', state: 'Karnataka', zone: 'metro' },
  '570': { city: 'Mysuru', state: 'Karnataka', zone: 'regional' },
  '575': { city: 'Mangaluru', state: 'Karnataka', zone: 'regional' },
  '600': { city: 'Chennai', state: 'Tamil Nadu', zone: 'metro' },
  '641': { city: 'Coimbatore', state: 'Tamil Nadu', zone: 'regional' },
  '682': { city: 'Kochi', state: 'Kerala', zone: 'regional' },
  '695': { city: 'Thiruvananthapuram', state: 'Kerala', zone: 'regional' },
  '700': { city: 'Kolkata', state: 'West Bengal', zone: 'metro' },
  '751': { city: 'Bhubaneswar', state: 'Odisha', zone: 'regional' },
  '781': { city: 'Guwahati', state: 'Assam', zone: 'remote' },
  '800': { city: 'Patna', state: 'Bihar', zone: 'regional' },
  '834': { city: 'Ranchi', state: 'Jharkhand', zone: 'regional' },
}

const TWO_DIGIT_REGIONS: Record<string, { city: string; state: string; zone: 'metro' | 'regional' | 'remote' }> = {
  '11': { city: 'New Delhi', state: 'Delhi', zone: 'metro' },
  '12': { city: 'Gurugram', state: 'Haryana', zone: 'metro' },
  '13': { city: 'Ambala', state: 'Haryana', zone: 'regional' },
  '14': { city: 'Jalandhar', state: 'Punjab', zone: 'regional' },
  '15': { city: 'Bathinda', state: 'Punjab', zone: 'regional' },
  '16': { city: 'Chandigarh', state: 'Chandigarh', zone: 'regional' },
  '17': { city: 'Shimla', state: 'Himachal Pradesh', zone: 'remote' },
  '18': { city: 'Jammu', state: 'Jammu and Kashmir', zone: 'remote' },
  '19': { city: 'Srinagar', state: 'Jammu and Kashmir', zone: 'remote' },
  '20': { city: 'Noida', state: 'Uttar Pradesh', zone: 'metro' },
  '21': { city: 'Prayagraj', state: 'Uttar Pradesh', zone: 'regional' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh', zone: 'regional' },
  '23': { city: 'Varanasi', state: 'Uttar Pradesh', zone: 'regional' },
  '24': { city: 'Bareilly', state: 'Uttar Pradesh', zone: 'regional' },
  '25': { city: 'Meerut', state: 'Uttar Pradesh', zone: 'regional' },
  '26': { city: 'Nainital', state: 'Uttarakhand', zone: 'regional' },
  '27': { city: 'Gorakhpur', state: 'Uttar Pradesh', zone: 'regional' },
  '28': { city: 'Agra', state: 'Uttar Pradesh', zone: 'regional' },
  '29': { city: 'Agra', state: 'Uttar Pradesh', zone: 'regional' },
  '30': { city: 'Jaipur', state: 'Rajasthan', zone: 'regional' },
  '31': { city: 'Udaipur', state: 'Rajasthan', zone: 'regional' },
  '32': { city: 'Kota', state: 'Rajasthan', zone: 'regional' },
  '33': { city: 'Bikaner', state: 'Rajasthan', zone: 'regional' },
  '34': { city: 'Jodhpur', state: 'Rajasthan', zone: 'regional' },
  '35': { city: 'Jodhpur', state: 'Rajasthan', zone: 'regional' },
  '36': { city: 'Rajkot', state: 'Gujarat', zone: 'regional' },
  '37': { city: 'Bhuj', state: 'Gujarat', zone: 'regional' },
  '38': { city: 'Ahmedabad', state: 'Gujarat', zone: 'metro' },
  '39': { city: 'Surat', state: 'Gujarat', zone: 'regional' },
  '40': { city: 'Mumbai', state: 'Maharashtra', zone: 'metro' },
  '41': { city: 'Pune', state: 'Maharashtra', zone: 'metro' },
  '42': { city: 'Nashik', state: 'Maharashtra', zone: 'regional' },
  '43': { city: 'Aurangabad', state: 'Maharashtra', zone: 'regional' },
  '44': { city: 'Nagpur', state: 'Maharashtra', zone: 'regional' },
  '45': { city: 'Indore', state: 'Madhya Pradesh', zone: 'regional' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh', zone: 'regional' },
  '47': { city: 'Gwalior', state: 'Madhya Pradesh', zone: 'regional' },
  '48': { city: 'Jabalpur', state: 'Madhya Pradesh', zone: 'regional' },
  '49': { city: 'Raipur', state: 'Chhattisgarh', zone: 'regional' },
  '50': { city: 'Hyderabad', state: 'Telangana', zone: 'metro' },
  '51': { city: 'Tirupati', state: 'Andhra Pradesh', zone: 'regional' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh', zone: 'regional' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh', zone: 'regional' },
  '54': { city: 'Hyderabad', state: 'Telangana', zone: 'regional' },
  '55': { city: 'Hyderabad', state: 'Telangana', zone: 'regional' },
  '56': { city: 'Bengaluru', state: 'Karnataka', zone: 'metro' },
  '57': { city: 'Mysuru', state: 'Karnataka', zone: 'regional' },
  '58': { city: 'Hubballi', state: 'Karnataka', zone: 'regional' },
  '59': { city: 'Belagavi', state: 'Karnataka', zone: 'regional' },
  '60': { city: 'Chennai', state: 'Tamil Nadu', zone: 'metro' },
  '61': { city: 'Thanjavur', state: 'Tamil Nadu', zone: 'regional' },
  '62': { city: 'Madurai', state: 'Tamil Nadu', zone: 'regional' },
  '63': { city: 'Salem', state: 'Tamil Nadu', zone: 'regional' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu', zone: 'regional' },
  '65': { city: 'Chennai', state: 'Tamil Nadu', zone: 'regional' },
  '66': { city: 'Coimbatore', state: 'Tamil Nadu', zone: 'regional' },
  '67': { city: 'Kozhikode', state: 'Kerala', zone: 'regional' },
  '68': { city: 'Kochi', state: 'Kerala', zone: 'regional' },
  '69': { city: 'Thiruvananthapuram', state: 'Kerala', zone: 'regional' },
  '70': { city: 'Kolkata', state: 'West Bengal', zone: 'metro' },
  '71': { city: 'Howrah', state: 'West Bengal', zone: 'regional' },
  '72': { city: 'Kharagpur', state: 'West Bengal', zone: 'regional' },
  '73': { city: 'Siliguri', state: 'West Bengal', zone: 'regional' },
  '74': { city: 'Port Blair', state: 'Andaman and Nicobar Islands', zone: 'remote' },
  '75': { city: 'Bhubaneswar', state: 'Odisha', zone: 'regional' },
  '76': { city: 'Cuttack', state: 'Odisha', zone: 'regional' },
  '77': { city: 'Rourkela', state: 'Odisha', zone: 'regional' },
  '78': { city: 'Guwahati', state: 'Assam', zone: 'remote' },
  '79': { city: 'Shillong', state: 'Meghalaya', zone: 'remote' },
  '80': { city: 'Patna', state: 'Bihar', zone: 'regional' },
  '81': { city: 'Bhagalpur', state: 'Bihar', zone: 'regional' },
  '82': { city: 'Gaya', state: 'Bihar', zone: 'regional' },
  '83': { city: 'Ranchi', state: 'Jharkhand', zone: 'regional' },
  '84': { city: 'Muzaffarpur', state: 'Bihar', zone: 'regional' },
  '85': { city: 'Purnia', state: 'Bihar', zone: 'regional' },
}

const FIRST_DIGIT_FALLBACK_STATE: Record<string, string> = {
  '1': 'Delhi',
  '2': 'Uttar Pradesh',
  '3': 'Rajasthan',
  '4': 'Maharashtra',
  '5': 'Telangana',
  '6': 'Tamil Nadu',
  '7': 'West Bengal',
  '8': 'Bihar',
  '9': 'Delhi',
}

export function lookupIndianPincode(pincode: string): IndianPincodeLocation | null {
  const clean = pincode.trim()
  if (!/^[1-9][0-9]{5}$/.test(clean)) return null
  const p3 = clean.slice(0, 3)
  const p2 = clean.slice(0, 2)
  const exact3 = THREE_DIGIT_CITIES[p3]
  if (exact3) {
    return {
      pincode: clean,
      city: exact3.city,
      state: exact3.state,
      zone: exact3.zone ?? 'regional',
    }
  }
  const match2 = TWO_DIGIT_REGIONS[p2]
  if (match2) {
    return {
      pincode: clean,
      city: match2.city,
      state: match2.state,
      zone: match2.zone,
    }
  }
  return {
    pincode: clean,
    city: '',
    state: FIRST_DIGIT_FALLBACK_STATE[clean[0]] ?? 'Karnataka',
    zone: 'regional',
  }
}

export interface EnrichedPincodeServiceability extends PincodeServiceability {
  city: string
  state: string
  source: 'shiprocket_live' | 'delhivery_live' | 'india_postal_directory'
}

export async function checkLiveCourierServiceability(
  pincode: string,
  config?: StorePricingConfig,
): Promise<EnrichedPincodeServiceability> {
  const base = checkPincodeServiceability(pincode, config)
  const location = lookupIndianPincode(pincode)

  if (!base.serviceable || !location) {
    return {
      ...base,
      city: '',
      state: '',
      source: 'india_postal_directory',
    }
  }

  const delhiveryToken = process.env.DELHIVERY_API_TOKEN?.trim()
  if (delhiveryToken) {
    try {
      const res = await fetch(
        `https://track.delhivery.com/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(base.pincode)}`,
        {
          headers: { Authorization: `Token ${delhiveryToken}` },
          signal: AbortSignal.timeout(4000),
        },
      )
      if (res.ok) {
        const json = (await res.json()) as {
          delivery_codes?: Array<{
            postal_code?: { cod?: string; state_code?: string; city?: string }
          }>
        }
        const entry = json.delivery_codes?.[0]?.postal_code
        if (entry) {
          return {
            ...base,
            codAvailable: base.codAvailable && String(entry.cod ?? 'Y').toUpperCase() === 'Y',
            carrier: 'Delhivery Live',
            city: entry.city?.trim() || location.city,
            state: location.state,
            source: 'delhivery_live',
          }
        }
      }
    } catch {
      // Fallback cleanly to deterministic India postal lookup
    }
  }

  return {
    ...base,
    city: location.city,
    state: location.state,
    source: 'india_postal_directory',
  }
}

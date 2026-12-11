export interface UtmParams {
  utmId: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  utmContent: string;
}

export const EMPTY_UTM_PARAMS: UtmParams = {
  utmId: '',
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
  utmTerm: '',
  utmContent: '',
};

export interface UtmPresetTemplate {
  id: string;
  label: string;
  params: Partial<UtmParams>;
}

export const UTM_CHANNEL_PRESETS: UtmPresetTemplate[] = [
  {
    id: 'event-banner',
    label: 'Event Standee',
    params: {
      utmSource: 'event',
      utmMedium: 'qr_standee',
    },
  },
  {
    id: 'print-flyer',
    label: 'Print Flyer',
    params: {
      utmSource: 'print_flyer',
      utmMedium: 'qr_code',
    },
  },
  {
    id: 'product-tag',
    label: 'Product Tag',
    params: {
      utmSource: 'product_packaging',
      utmMedium: 'qr_tag',
    },
  },
  {
    id: 'social-ad',
    label: 'Social Media',
    params: {
      utmSource: 'social',
      utmMedium: 'social_post',
    },
  },
  {
    id: 'newsletter',
    label: 'Email Newsletter',
    params: {
      utmSource: 'newsletter',
      utmMedium: 'email',
    },
  },
];

const UTM_KEY_MAP: ReadonlyArray<[keyof UtmParams, string]> = [
  ['utmId', 'utm_id'],
  ['utmSource', 'utm_source'],
  ['utmMedium', 'utm_medium'],
  ['utmCampaign', 'utm_campaign'],
  ['utmTerm', 'utm_term'],
  ['utmContent', 'utm_content'],
];

export function formatUtmValue(raw: string, normalizeLowercase: boolean): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!normalizeLowercase) return trimmed;
  return trimmed.toLowerCase().replace(/\s+/g, '_');
}

export interface BuiltUtmUrlResult {
  url: string;
  isValidBaseUrl: boolean;
  hasAnyUtm: boolean;
  missingRecommended: Array<'utm_source' | 'utm_medium' | 'utm_campaign'>;
}

export function buildUtmCampaignUrl(
  rawBaseUrl: string,
  params: UtmParams,
  normalizeLowercase = false
): BuiltUtmUrlResult {
  const trimmedBase = rawBaseUrl.trim() || 'https://example.com';
  const withProtocol = /^https?:\/\//i.test(trimmedBase)
    ? trimmedBase
    : `https://${trimmedBase}`;

  const missingRecommended: Array<'utm_source' | 'utm_medium' | 'utm_campaign'> = [];
  if (!params.utmSource.trim()) missingRecommended.push('utm_source');
  if (!params.utmMedium.trim()) missingRecommended.push('utm_medium');
  if (!params.utmCampaign.trim()) missingRecommended.push('utm_campaign');

  let hasAnyUtm = false;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        url: trimmedBase,
        isValidBaseUrl: false,
        hasAnyUtm: false,
        missingRecommended,
      };
    }

    for (const [propKey, queryKey] of UTM_KEY_MAP) {
      const formatted = formatUtmValue(params[propKey], normalizeLowercase);
      if (formatted) {
        parsed.searchParams.set(queryKey, formatted);
        hasAnyUtm = true;
      } else {
        parsed.searchParams.delete(queryKey);
      }
    }

    return {
      url: parsed.toString(),
      isValidBaseUrl: true,
      hasAnyUtm,
      missingRecommended,
    };
  } catch {
    return {
      url: trimmedBase,
      isValidBaseUrl: false,
      hasAnyUtm: false,
      missingRecommended,
    };
  }
}

export function parseUtmFromUrl(rawUrl: string): {
  baseUrl: string;
  params: UtmParams;
  hasUtm: boolean;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      baseUrl: '',
      params: { ...EMPTY_UTM_PARAMS },
      hasUtm: false,
    };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    const params: UtmParams = { ...EMPTY_UTM_PARAMS };
    let hasUtm = false;

    for (const [propKey, queryKey] of UTM_KEY_MAP) {
      const val = parsed.searchParams.get(queryKey) || '';
      if (val) {
        params[propKey] = val;
        hasUtm = true;
        parsed.searchParams.delete(queryKey);
      }
    }

    return {
      baseUrl: parsed.toString(),
      params,
      hasUtm,
    };
  } catch {
    return {
      baseUrl: trimmed,
      params: { ...EMPTY_UTM_PARAMS },
      hasUtm: false,
    };
  }
}

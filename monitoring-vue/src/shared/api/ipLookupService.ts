import axios from "@utils/axios";

export interface IpInfo {
  status: "success" | "fail";
  continent?: string;
  continentCode?: string;
  country?: string;
  countryCode?: string;
  region?: string;
  regionName?: string;
  city?: string;
  district?: string;
  zip?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  offset?: number;
  currency?: string;
  isp?: string;
  org?: string;
  as?: string;
  asname?: string;
  reverse?: string;
  mobile?: boolean;
  proxy?: boolean;
  hosting?: boolean;
  query?: string;
  message?: string;
}

export const ipLookupService = {
  /**
   * Look up geolocation info for an IP address.
   */
  async lookup(ip: string): Promise<IpInfo> {
    const res = await axios.get("/tools/ip-lookup", {
      params: { ip },
    });
    return res.data || res;
  },
};

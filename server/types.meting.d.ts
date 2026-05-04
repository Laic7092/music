declare module "@meting/core" {
  type Platform = "netease" | "tencent" | "kugou" | "kuwo" | "baidu";

  interface MetingOptions {
    page?: number;
    limit?: number;
  }

  export default class Meting {
    constructor(platform: string);
    format(enable: boolean): void;
    site(platform: string): void;
    search(query: string, options?: MetingOptions): Promise<string>;
    url(id: string, br?: number): Promise<string>;
    lyric(id: string): Promise<string>;
    pic(id: string, size?: number): Promise<string>;
    song(id: string): Promise<string>;
    album(id: string): Promise<string>;
    artist(id: string): Promise<string>;
    playlist(id: string): Promise<string>;
  }
}

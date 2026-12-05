export type PlacementPolicy = 'private' | 'sovereign' | 'hybrid' | 'cloud'

export interface HanzoOssRuntimeConfig {
  placement?: PlacementPolicy
  apiHost?: string
  iamHost?: string
  siteHost?: string
  clientId?: string
}

declare global {
  interface Window {
    __HANZO_OSS_CONFIG__?: HanzoOssRuntimeConfig
  }
}

export {}

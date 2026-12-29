import type { HostMethods } from 'orca/host'

export type ProjectList = HostMethods['project.list']['result']
export type Project = ProjectList['projects'][number]

declare module 'orca' {
  interface PluginRequests {
    'projects.list': { output: ProjectList }
  }
}

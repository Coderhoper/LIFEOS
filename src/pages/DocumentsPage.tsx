import { AttachmentPanel } from '../components/AttachmentPanel'

export function DocumentsPage() {
  return <div>
    <div className="page-heading"><div><p className="eyebrow">Private storage</p><h1>Document Vault</h1><p className="page-subtitle">Search, organize, and securely manage your personal records.</p></div></div>
    <AttachmentPanel />
  </div>
}

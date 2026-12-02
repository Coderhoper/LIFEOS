type Props = { accept?: string; maxBytes?: number; onSelect: (file: File) => void; disabled?: boolean }
export function FileUploader({ accept = 'image/*,.pdf,.docx,.xlsx', maxBytes = 20 * 1024 * 1024, onSelect, disabled }: Props) {
  return <label className={`file-uploader ${disabled ? 'disabled' : ''}`}>Choose a file<input type="file" accept={accept} disabled={disabled} onChange={(event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > maxBytes) {
      event.currentTarget.setCustomValidity('File exceeds the allowed size.')
      event.currentTarget.reportValidity()
      event.currentTarget.setCustomValidity('')
      return
    }
    onSelect(file)
  }}/></label>
}

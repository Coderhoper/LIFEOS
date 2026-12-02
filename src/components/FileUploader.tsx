type Props = { accept?: string; maxBytes?: number; onSelect: (file: File) => void; disabled?: boolean }
export function FileUploader({ accept = 'image/*,.pdf,.docx,.xlsx', maxBytes = 20 * 1024 * 1024, onSelect, disabled }: Props) {
  function handleSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    if (file.size > maxBytes) {
      input.setCustomValidity('File exceeds the allowed size.')
      input.reportValidity()
      input.setCustomValidity('')
      input.value = ''
      return
    }
    onSelect(file)
    input.value = ''
  }

  const supportsCamera = accept.includes('image')
  return <div className={`file-uploader-group ${disabled ? 'disabled' : ''}`}>
    <label className="file-uploader">Choose from device<input type="file" accept={accept} disabled={disabled} onChange={handleSelect} /></label>
    {supportsCamera && <label className="file-uploader">Take photo<input type="file" accept="image/*" capture="environment" disabled={disabled} onChange={handleSelect} /></label>}
  </div>
}

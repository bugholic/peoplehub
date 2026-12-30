import { File } from 'expo-file-system';

/**
 * Multipart body for the upload routes, which read one `file` field. Expo's global fetch rejects React Native's
 * `{ uri, name, type }` parts ("Unsupported FormDataPart implementation"); a `File` supplies the bytes, name and type.
 */
export function fileForm(uri: string): FormData {
  const form = new FormData();
  form.append('file', new File(uri));
  return form;
}

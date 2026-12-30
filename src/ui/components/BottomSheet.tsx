import { DialogFrame, type ModalProps } from './Modal';
export type BottomSheetProps = ModalProps;
export function BottomSheet(props: BottomSheetProps) {
  return <DialogFrame {...props} sheet />;
}

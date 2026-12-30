// A question asked over the page before something is done that others will see or that cannot be taken back: forking a deck, deleting one, moving one between everyone and its owner alone. It is React Aria's alert dialog over a shade, which keeps the keys inside it while it is open, shuts on Escape or a press beside it, and gives the focus back to what opened it.
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import styles from "./deck.module.css";

/**
 * The question, opened by the button it is beside in a `DialogTrigger`, or by `isOpen` where something that is no button opens it (a switch). A button in it with `slot="close"` shuts it.
 * @param label what is asked, in a few words, for whoever has the page read to them.
 */
export const Question = ({
  label,
  isOpen,
  onOpenChange,
  children
}: {
  label: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}): React.JSX.Element => (
  <ModalOverlay
    isDismissable
    className="shade"
    data-over=""
    {...(isOpen === undefined ? {} : { isOpen })}
    {...(onOpenChange === undefined ? {} : { onOpenChange })}
  >
    <Modal className={styles.confirm ?? ""}>
      <Dialog role="alertdialog" aria-label={label}>
        {children}
      </Dialog>
    </Modal>
  </ModalOverlay>
);

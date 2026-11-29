import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh';
import 'dayjs/locale/zh-tw';
import 'dayjs/locale/vi';
import 'dayjs/locale/fr';
import 'dayjs/locale/it';
import 'dayjs/locale/uk';
import 'dayjs/locale/tr';
import 'dayjs/locale/es';
import 'dayjs/locale/pt';
import 'dayjs/locale/pt-br';

dayjs.extend(relativeTime);

export default dayjs;

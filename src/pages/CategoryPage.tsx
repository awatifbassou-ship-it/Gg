import { useParams } from 'react-router-dom';
import ContentList from '../components/ContentList';

export default function CategoryPage() {
  const { categoryId = '' } = useParams();
  return <ContentList key={categoryId} source={{ type: 'category', categoryId }} />;
}

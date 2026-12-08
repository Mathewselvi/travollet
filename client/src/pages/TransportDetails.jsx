import { useParams } from 'react-router-dom';
import { useTrip } from '../context/hooks';
import DetailLayout, { DetailNotFound, DetailSkeleton } from '../components/DetailLayout';
import { userAPI } from '../utils/api';
import { formatMoney, vehicleTypeLabel } from '../utils/format';
import { toast } from '../utils/toast';
import { addToTripDraft } from '../utils/tripDraft';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadVehicle = (id) => userAPI.getTransportationDetails(id).then((r) => r.data);

const TransportDetails = () => {
  const { id } = useParams();
  const { trip, addTransportation } = useTrip();
  const { data: transport, loading, error } = useAsync(id, loadVehicle);
  usePageMeta(transport?.name || 'Transport', transport?.description?.slice(0, 155));

  if (loading) return <DetailSkeleton />;
  if (error || !transport) return <DetailNotFound title="Vehicle Not Found" backTo="/customize" backLabel="See Available Vehicles" />;

  const handleAddToTrip = () => {
    addTransportation(transport);
    addToTripDraft({ transportation: transport });
    toast.success(`${transport.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
  };

  return (
    <DetailLayout
      images={transport.images}
      badge={vehicleTypeLabel(transport.type)}
      title={transport.name}
      overviewTitle="Vehicle Overview"
      description={transport.description}
      lists={[{ title: 'Features', items: transport.features }]}
      priceLabel="Daily Rate"
      price={formatMoney(transport.pricePerDay)}
      inTrip={trip.transportation?._id === transport._id}
      onAdd={handleAddToTrip}
      note="*Nothing to pay online. You pay after we confirm."
    />
  );
};

export default TransportDetails;
